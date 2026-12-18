import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {reportPilotCreate} from './stateless-reply-lab.mjs';
const requestId=randomUUID();
test('only the expected create response confirms a task',async()=>{
 assert.deepEqual(await reportPilotCreate(()=>new Response(null,{status:201}),requestId),{outcome:'created',requestId});
 for(const status of [200,202,204,302,409,429,500,504]){
  assert.deepEqual(await reportPilotCreate(()=>new Response(null,{status}),requestId),{outcome:'unconfirmed',requestId});
 }
});
test('authentication rejection is not a success and response details stay private',async()=>{
 for(const status of [401,403]){
  assert.deepEqual(await reportPilotCreate(()=>new Response('fixture internal detail',{status}),requestId),{outcome:'denied',requestId});
 }
});
test('an uncertain result preserves the request ID and does not retry on its own',async()=>{
 let calls=0;
 assert.deepEqual(await reportPilotCreate(()=>{calls++;throw new Error('fixture socket closed')},requestId),{outcome:'unconfirmed',requestId});
 assert.equal(calls,1);
});
