import assert from 'node:assert/strict';
import {createHash, randomBytes, randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {test} from 'node:test';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {restrictedSessionMcp} from './session-mcp-lab.mjs';
import {PGlite} from '@electric-sql/pglite';
import {makeSessionLeaseLab} from './session-lease-lab.mjs';
import {makePilotRpcLab,makePilotSessionVerifierLab} from './backend-pilot-rpc-lab.mjs';

const pack = x => Buffer.from(JSON.stringify(x)).toString('base64url');
test('the managed SDK shape creates and revokes against the public migration stack in a disposable database',async()=>{
 const db=new PGlite(), origin='https://fixture.invalid', owner='fixture-owner', other='fixture-other';
 let client, server;
 try {
  await db.exec(`CREATE ROLE authenticated NOLOGIN; CREATE ROLE anon NOLOGIN;
     CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO authenticated,anon;
     CREATE TABLE auth."user"(id text PRIMARY KEY);
     INSERT INTO auth."user"(id) VALUES ('fixture-owner'),('fixture-other');
     CREATE FUNCTION auth.uid() RETURNS text LANGUAGE sql AS
     'SELECT NULLIF(current_setting(''fixture.uid'',true),'''')';`);
  for(const file of (await readdir('../../../amplify-schema')).filter(f=>f.endsWith('.sql')).sort()){
    try { await db.exec(await readFile('../../../amplify-schema/'+file,'utf8')); }
    catch(e){ throw new Error(file+': '+e.message); }
  }
  const grants="SELECT has_table_privilege('authenticated','public.tasks','DELETE') AS task_delete, has_table_privilege('authenticated','public.tasks','INSERT') AS task_insert";
  const before=(await db.query(grants)).rows;
  await db.exec(await readFile('session-create-lab.sql','utf8'));
  assert.deepEqual((await db.query(grants)).rows,before);
  assert.deepEqual(before,[{task_delete:false,task_insert:true}]);
  await db.exec("UPDATE kolium_session_pilot.pilot_control SET enabled=true; INSERT INTO kolium_session_pilot.pilot_allowed VALUES ('fixture-owner')");
  await db.exec("SET ROLE authenticated; SELECT set_config('fixture.uid','fixture-owner',false);");
  const agent='kolium_pilot_'+randomBytes(32).toString('base64url'), fp=createHash('sha256').update(agent).digest('hex');
  const expiration=Date.now()+120000;
  const session=[pack({alg:'RS256',typ:'JWT'}),pack({sub:owner,exp:Math.floor(expiration/1000)}),'ZmFrZQ'].join('.');
  const issue=(await db.query('SELECT public.pilot_issue_via_session($1)',[fp]));
  assert.equal(issue.rows.length,1);
  const otherSession=[pack({alg:'RS256',typ:'JWT'}),pack({sub:owner,exp:Math.floor(expiration/1000)}),'b3RoZXI'].join('.');
  const identities=new Map([[session,owner],[otherSession,other]]);
  const config={expectedOrigin:origin,backendUrl:origin,publishableKey:'fixture-key',
   transport:async(to,init)=>{
    const identity=identities.get(new Headers(init.headers).get('authorization')?.slice(7));
    if(!identity) return new Response(null,{status:401});
    await db.query("SELECT set_config('fixture.uid',$1,false)",[identity]);
    try {
     if(to.pathname.endsWith('/pilot_verify_invited_session')) {
      const r=await db.query('SELECT public.pilot_verify_invited_session() AS owner');
      return Response.json(r.rows[0].owner);
     }
     const body=JSON.parse(init.body);
     assert.deepEqual(Object.keys(body).sort(),['p_fingerprint','p_request','p_title']);
     const {p_request,p_title,p_fingerprint}=body;
     const r=await db.query('SELECT public.pilot_create_via_session($1,$2,$3) AS id',[p_request,p_title,p_fingerprint]);
     return Response.json(r.rows[0].id);
    } catch { return new Response(null,{status:403}); }
   }};
  const bridge=makeSessionLeaseLab({enabled:true,expectedOrigin:origin,invitedOwners:[owner],
    verifySession:makePilotSessionVerifierLab(config),createTask:makePilotRpcLab(config)});
  // The uninvited fixture claims the invited subject, but the managed-backend
  // fixture resolves identity independently; no lease may be bound for it.
  await assert.rejects(bridge.bind({fingerprint:fp,providerSession:otherSession}));
  await bridge.bind({fingerprint:fp,providerSession:session});
  const cmd={token:agent,title:'Fictitious Kolium pilot task',requestId:randomUUID()};
  const [clientTransport,serverTransport]=InMemoryTransport.createLinkedPair();
  server=restrictedSessionMcp({bridge,agentToken:agent});
  await server.connect(serverTransport);
  client=new Client({name:'fixture-terminal',version:'0.1.0'});
  await client.connect(clientTransport);
  const {tools}=await client.listTools();
  assert.deepEqual(tools.map(t=>t.name),['create_task']);
  assert.deepEqual(Object.keys(tools[0].inputSchema.properties).sort(),['request_id','title']);
  const create=(args)=>client.callTool({name:'create_task',arguments:args});
  const invalid=await create({title:cmd.title,request_id:cmd.requestId,owner:other});
  assert.equal(invalid.isError,true);
  assert.equal((await db.query('SELECT id FROM public.tasks')).rows.length,0);
  const result=(await create({title:cmd.title,request_id:cmd.requestId})).structuredContent;
  assert.match(result.taskId,/^[1-9][0-9]*$/);
  assert.deepEqual((await create({title:cmd.title,request_id:cmd.requestId})).structuredContent,result);
  assert.deepEqual((await db.query('SELECT id::text as id,title,status,user_id FROM public.tasks')).rows,
     [{id:result.taskId,title:cmd.title,status:'Open',user_id:owner}]);
  await db.query("SELECT set_config('fixture.uid',$1,false)",[other]);
  assert.equal((await db.query('SELECT id FROM public.tasks')).rows.length,0);
  await db.query("SELECT set_config('fixture.uid',$1,false)",[owner]);
  const revoked=await db.query('SELECT public.pilot_revoke_via_session($1) AS revoked',[fp]);
  assert.equal(revoked.rows[0].revoked,true);
  const denied=await create({title:cmd.title,request_id:randomUUID()});
  assert.equal(denied.isError,true);
  assert.equal(denied.structuredContent,undefined);
  assert.equal(JSON.stringify(denied).includes(agent),false);
  assert.equal((await db.query('SELECT id FROM public.tasks')).rows.length,1);
 } finally {await Promise.allSettled([client?.close(),server?.close()]); await db.close();}
});
