import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makePilotRpcLab,makePilotSessionVerifierLab} from './backend-pilot-rpc-lab.mjs';

const origin='https://fixture.invalid';
const b64 = x => Buffer.from(JSON.stringify(x)).toString('base64url');
// Deliberately unsigned fixture, used only by the intercepted transport.
const session = [b64({alg:'RS256',typ:'JWT'}),b64({sub:'fictional',exp:Math.floor(Date.now()/1000)+90}), 'ZmFrZQ'].join('.');
const args={origin,session,title:'Fictitious task',fingerprint:'a'.repeat(64),
  requestId:'12345678-1234-4321-9876-1234567890ab', token:'never-forward', owner:'never-select'};
const config={expectedOrigin:origin,backendUrl:origin,publishableKey:'fixture-public-key'};
test('pinned Amplify SDK uses only the user session and one operation',async()=>{
  const calls=[];
  const run=makePilotRpcLab({...config,transport:async(to,init)=>{
    calls.push({to:String(to),auth:new Headers(init.headers).get('authorization'),
      body:JSON.parse(init.body),redirect:init.redirect,credentials:init.credentials});
    return Response.json('9007199254740993');
  }});
  assert.equal(await run(args),'9007199254740993');
  assert.deepEqual(calls,[{to:origin+'/rest/rpc/pilot_create_via_session',auth:'Bearer '+session,
    body:{p_request:args.requestId,p_title:args.title,p_fingerprint:args.fingerprint},redirect:'error',credentials:'omit'}]);
});
test('wrong branch and missing session never call the backend',async()=>{
  let calls=0;const transport=async()=>{calls++;};
  assert.throws(()=>makePilotRpcLab({...config,backendUrl:'https://other.invalid',transport}));
  const run=makePilotRpcLab({...config,transport});
  await assert.rejects(run({...args,origin:'https://other.invalid'}));
  await assert.rejects(run({...args,session:''}));
  assert.equal(calls,0);
});
test('unauthorized and malformed responses expose no backend details or false IDs',async()=>{
  for (const res of [Response.json({message:'private backend details'},{status:403}),Response.json({id:'1'})]){
    const run=makePilotRpcLab({...config,transport:async()=>res});
    await assert.rejects(run(args),{message:'Pilot operation unavailable'});
  }
});

test('lease owner is read from the fixed backend, not unverified JWT claims',async()=>{
 const calls=[];
 const run=makePilotSessionVerifierLab({...config,transport:async(to,init)=>{
   calls.push(String(to));assert.deepEqual(JSON.parse(init.body),{});
   return Response.json('owner-verified-by-fixture');
 }});
 assert.equal(await run({...args,origin:'https://other.invalid'}),null);
 assert.equal(await run({...args,session:'invalid'}),null);
 assert.equal((await run(args)).owner,'owner-verified-by-fixture');
 assert.deepEqual(calls,[origin+'/rest/rpc/pilot_verify_invited_session']);
 const denied=makePilotSessionVerifierLab({...config,transport:async()=>new Response(null,{status:401})});
 assert.equal(await denied(args),null);
});
