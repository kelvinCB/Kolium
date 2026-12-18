import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:https';
import {test} from 'node:test';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {makeSessionLeaseLab} from './session-lease-lab.mjs';
import {restrictedSessionHttpLab} from './session-mcp-http-lab.mjs';

test('terminal-style client negotiates the restricted MCP over local HTTPS',async()=>{
 const listener=createServer({key:readFileSync(process.env.LAB_KEY),cert:readFileSync(process.env.LAB_CERT)});
 listener.listen(0,'127.0.0.1');await once(listener,'listening');
 const origin='https://127.0.0.1:'+listener.address().port, url=origin+'/mcp';
 const backend='https://fixture.invalid', agentToken='kolium_pilot_'+randomBytes(32).toString('base64url');
 const fp=createHash('sha256').update(agentToken).digest('hex');
 const calls=[];let now=Date.now(), revoked=false;
 const bridge=makeSessionLeaseLab({enabled:true,expectedOrigin:backend,invitedOwners:['owner'],now:()=>now,
   verifySession:async()=>({owner:'owner',origin:backend,expiry:now+60000}),
   createTask:async params=>{if(revoked)throw new Error('revoked in fixture');calls.push(params);return '8';}});
 await bridge.bind({fingerprint:fp,providerSession:'fictional-user-session'});
 listener.on('request',restrictedSessionHttpLab({resource:url,bridge}));
 const client=new Client({name:'fixture-terminal',version:'0.1.0'});
 const auth={authorization:'Bearer '+agentToken};
 const probe=(headers={},path='/mcp')=>fetch(origin+path,{method:'POST',headers:{...headers,'content-type':'application/json'},body:'{}',redirect:'error'});
 try{
   const denied=await probe();assert.equal(denied.status,401);assert.equal(denied.headers.get('cache-control'),'no-store');
   for(const [headers,path,status] of [
     [{...auth,origin:'https://foreign.invalid'},'/mcp',403],
     [{...auth,cookie:'not-a-real-cookie'},'/mcp',400],
     [auth,'/mcp?unexpected=1',400],
     [auth,'/mi-cuenta',404],
     [{authorization:'Bearer kolium_pilot_'+randomBytes(32).toString('base64url')},'/mcp',401],
   ]) assert.equal((await probe(headers,path)).status,status);
   assert.equal(calls.length,0);
   await client.connect(new StreamableHTTPClientTransport(new URL(url),{requestInit:{headers:auth,redirect:'error'}}));
   assert.deepEqual((await client.listTools()).tools.map(t=>t.name),['create_task']);
   const arguments_={title:'Prueba de terminal HTTPS',request_id:randomUUID()};
   const res=await client.callTool({name:'create_task',arguments:arguments_});
   assert.deepEqual(res.structuredContent,{taskId:'8'});
   assert.deepEqual(calls,[{session:'fictional-user-session',origin:backend,fingerprint:fp,title:arguments_.title,requestId:arguments_.request_id}]);
   revoked=true;
   assert.equal((await client.callTool({name:'create_task',arguments:arguments_})).isError,true);
   assert.equal(calls.length,1);
   now+=61000;
   assert.equal((await probe(auth)).status,401);
 }finally{
   await client.close();
   listener.closeAllConnections();await new Promise(resolve=>listener.close(resolve));
 }
});
