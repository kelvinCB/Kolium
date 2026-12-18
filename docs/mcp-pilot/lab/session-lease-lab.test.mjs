import {createHash, randomBytes, randomUUID} from 'node:crypto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeSessionLeaseLab} from './session-lease-lab.mjs';
const origin='https://fixture.invalid';
const token='kolium_pilot_'+randomBytes(32).toString('base64url');
const fingerprint=createHash('sha256').update(token).digest('hex');
const request={token,title:'Synthetic task',requestId:randomUUID()};
function setup({owner='alice', reportedOrigin=origin, expired=false}={}){
  const providerSession='fictional-session-for-'+owner, calls=[];
  let now=1000;
  const lab=makeSessionLeaseLab({enabled:true,expectedOrigin:origin,invitedOwners:['alice'],now:()=>now,
    verifySession:async()=>({owner,origin:reportedOrigin,expiry:expired?0:now+999999}),
    createTask:async(input)=>{calls.push(input);return '9007199254740993';}});
  return {lab,calls,providerSession,advance:()=>{now+=300001;}};
}
test('short lease calls the fixed backend without forwarding the agent token',async()=>{
 const {lab,calls,providerSession,advance}=setup();
 await lab.bind({fingerprint,providerSession});
 assert.deepEqual(await lab.create(request),{taskId:'9007199254740993'});
 assert.deepEqual(calls,[{session:providerSession,origin,fingerprint,title:request.title,requestId:request.requestId}]);
 advance();await assert.rejects(lab.create(request));assert.equal(calls.length,1);
});
test('no lease without an invited, valid session for the configured backend',async()=>{
 for (const options of [{owner:'mallory'},{reportedOrigin:'https://elsewhere.invalid'},{expired:true}]){
   const {lab,calls,providerSession}=setup(options);
   await assert.rejects(lab.bind({fingerprint,providerSession}));
   await assert.rejects(lab.create(request));assert.equal(calls.length,0);
 }
});

test('omitted or non-boolean switch makes no calls to the backend',async()=>{
 let calls=0;
 for (const enabled of [undefined,false,'true']){
   const lab=makeSessionLeaseLab({enabled,expectedOrigin:origin,invitedOwners:['alice'],
     verifySession:async()=>{calls++;},
     createTask:async()=>{calls++;}});
   await assert.rejects(lab.bind({fingerprint,providerSession:'fictional'}));
   await assert.rejects(lab.create(request));
 }
 assert.equal(calls,0);
});

test('session retention ends on its scheduled expiry even with no new requests',async()=>{
 const events=[];let scheduled;
 const lab=makeSessionLeaseLab({enabled:true,expectedOrigin:origin,invitedOwners:['alice'],now:()=>1000,
  verifySession:async()=>({owner:'alice',origin,expiry:1500}),
  createTask:async()=>{events.push('backend');return '1';},
  scheduleExpiry:(ms,cb)=>{scheduled=cb;events.push(ms);return ()=>events.push('cleared');}});
 await lab.bind({fingerprint,providerSession:'fixture'});
 assert.deepEqual(events,[500]);
 scheduled();
 assert.deepEqual(events,[500,'cleared']);
 await assert.rejects(lab.create(request));
 assert.deepEqual(events,[500,'cleared']);
});

test('cannot bind when the server cannot schedule session expiry',async()=>{
 const lab=makeSessionLeaseLab({enabled:true,expectedOrigin:origin,invitedOwners:['alice'],
  verifySession:async()=>({owner:'alice',origin,expiry:Date.now()+3000}),
  createTask:async()=>{throw new Error('should never call backend');},
  scheduleExpiry:()=>{throw new Error('fixture failure');}});
 await assert.rejects(lab.bind({fingerprint,providerSession:'fixture'}));
 assert.equal(lab.hasActiveLease(token),false);
});

test('a fresh worker cannot use an agent token bound on a different worker',async()=>{
 const first=setup(), second=setup();
 await first.lab.bind({fingerprint,providerSession:first.providerSession});
 assert.equal(first.lab.hasActiveLease(token),true);
 assert.equal(second.lab.hasActiveLease(token),false);
 await assert.rejects(second.lab.create(request));
 assert.deepEqual(second.calls,[]);
 assert.deepEqual(await first.lab.create(request),{taskId:'9007199254740993'});
 assert.equal(first.calls.length,1);
});
