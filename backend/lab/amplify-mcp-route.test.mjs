import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {test} from 'node:test';
import express from 'express';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import routeModule from '../src/routes/amplifyMcp.js';

test('hosted-shaped MCP creates only for a valid owner token and deduplicates stateless retries',async()=>{
 const token='kolium_pilot_'+randomBytes(32).toString('base64url');
 const fingerprint=createHash('sha256').update(token).digest('hex');
 const receipts=new Map(); let revoked=false, enabled=true, created=0;
 let backendOptions;
 const makeBackend=(_url,_key,options)=>{
  backendOptions=options;
  return {from(table){
   let inserted;
   const query={
    select(){return this;},eq(){return this;},is(){return this;},gt(){return this;},limit(){return this;},
    maybeSingle:async()=>table==='personal_access_tokens'
      ? (enabled&&!revoked?{data:{id:'token-row',user_id:'alice'},error:null}:{data:null,error:null})
      : {data:receipts.get(inserted?.mcp_request_key??query.key)??null,error:null},
    insert(row){inserted=row;return this;},
    single:async()=>{
     if(table!=='tasks'||!enabled||revoked||inserted.user_id!=='alice')return {data:null,error:{code:'42501'}};
     if(receipts.has(inserted.mcp_request_key))return {data:null,error:{code:'23505'}};
     created++;const record={id:String(created),mcp_request_title:inserted.mcp_request_title};
     receipts.set(inserted.mcp_request_key,record);return {data:record,error:null};
    },
   };
   Object.defineProperty(query,'key',{set(value){query._key=value;},get(){return query._key;}});
   const originalEq=query.eq;
   query.eq=function(column,value){if(table==='tasks'&&column==='mcp_request_key')query.key=value;return originalEq.call(this,column,value);};
   return query;
  }};
 };
 const env={
   KOLIUM_MCP_ENABLED:'1',KOLIUM_MCP_ORIGIN:'https://pilot.example',
   AMPLIFY_ENVIRONMENT_NAME:'preview',AMPLIFY_BACKEND_BRANCH_ARN:'arn:aws:amplifygen3:us-east-2:188066927139:app/kolium-migration-preview/environment/preview/branch/source-upload',
   AMPLIFY_BACKEND_URL:'https://backend.example/',AMPLIFY_BACKEND_PUBLISHABLE_KEY:'public-test-key',
 };
 const app=express();app.use('/api/mcp',routeModule.createAmplifyMcp(env,{makeBackend}));
 const listener=app.listen(0,'127.0.0.1');await once(listener,'listening');
 const url=new URL(`http://127.0.0.1:${listener.address().port}/api/mcp`);
 const client=new Client({name:'route-test',version:'0.1.0'});
 const auth={authorization:'Bearer '+token};
 try{
  const noToken=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:'{}'});
  assert.equal(noToken.status,401);
  const foreign=await fetch(url,{method:'POST',headers:{...auth,origin:'https://foreign.example','content-type':'application/json'},body:'{}'});
  assert.equal(foreign.status,400);
  const cookie=await fetch(url,{method:'POST',headers:{...auth,cookie:'x=y','content-type':'application/json'},body:'{}'});
  assert.equal(cookie.status,400);
  await client.connect(new StreamableHTTPClientTransport(url,{requestInit:{headers:auth,redirect:'error'}}));
  assert.deepEqual((await client.listTools()).tools.map(tool=>tool.name),['create_task']);
  const requestId=randomUUID();
  const args={title:'Tarea MCP de prueba',request_id:requestId};
  const first=await client.callTool({name:'create_task',arguments:args});
  assert.equal(first.structuredContent.taskId,'1');
  assert.equal(created,1);
  const retry=await client.callTool({name:'create_task',arguments:args});
  assert.equal(retry.structuredContent.taskId,'1');
  assert.equal(created,1);
  assert.equal(receipts.values().next().value.mcp_request_title,args.title);
  assert.equal(typeof backendOptions.global.fetch,'function');
  const otherOwner=await client.callTool({name:'create_task',arguments:{...args,request_id:randomUUID(),owner:'bob'}});
  assert.equal(otherOwner.isError,true);
  revoked=true;
  const denied=await client.callTool({name:'create_task',arguments:{...args,request_id:randomUUID()}});
  assert.equal(denied.isError,true);
  assert.equal(created,1);
  enabled=false;
  env.KOLIUM_MCP_ENABLED='0';
  const disabled=await fetch(url,{method:'POST',headers:{...auth,'content-type':'application/json'},body:'{}'});
  assert.equal(disabled.status,404);
 }finally{
  await client.close().catch(()=>{});listener.closeAllConnections();await new Promise(resolve=>listener.close(resolve));
 }
});
