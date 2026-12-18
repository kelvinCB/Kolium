import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {test} from 'node:test';
import {PGlite} from '@electric-sql/pglite';
import {makeSessionLeaseLab} from './session-lease-lab.mjs';
test('session operation keeps owner RLS, even with the same request ID',async()=>{
  const db=new PGlite(), id=randomUUID();
  try {
    await db.exec(`CREATE ROLE authenticated NOLOGIN; CREATE ROLE anon NOLOGIN;
      CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO authenticated;
      CREATE FUNCTION auth.uid() RETURNS text LANGUAGE sql AS
      'SELECT NULLIF(current_setting(''fixture.uid'',true),'''')';`);
    await db.exec(await readFile('fixture-schema.sql','utf8'));
    await db.exec('GRANT SELECT, INSERT ON public.tasks TO authenticated');
    await db.exec(await readFile('session-create-lab.sql','utf8'));
    await db.exec("INSERT INTO kolium_session_pilot.pilot_allowed VALUES ('alice'),('bob')");
    const aliceFp = randomBytes(32).toString('hex'), bobFp = randomBytes(32).toString('hex');
    const readOnlyFp = randomBytes(32).toString('hex'), expiredFp = randomBytes(32).toString('hex');
    await db.query("INSERT INTO kolium_session_pilot.pilot_tokens VALUES ($1,'alice',true,now()+interval '1 hour',NULL), ($2,'bob',true,now()+interval '1 hour',NULL), ($3,'alice',false,now()+interval '1 hour',NULL), ($4,'alice',true,now()-interval '1 hour',NULL)",[aliceFp,bobFp,readOnlyFp,expiredFp]);
    const make=(title,fp=aliceFp)=>db.query('SELECT public.pilot_create_via_session($1,$2,$3) AS id',[id,title,fp]);
    await db.exec('SET ROLE anon');
    await assert.rejects(()=>make('none'),{code:'42501'});
    await db.exec("RESET ROLE; SET ROLE authenticated; SELECT set_config('fixture.uid','alice',false)");
    assert.equal((await db.query('SELECT public.pilot_verify_invited_session() AS owner')).rows[0].owner,null);
    await assert.rejects(()=>make('pilot off'),{code:'42501'});
    await assert.rejects(()=>db.query('SELECT public.pilot_issue_via_session($1)',[randomBytes(32).toString('hex')]),{code:'42501'});
    await assert.rejects(()=>db.query('UPDATE kolium_session_pilot.pilot_control SET enabled=true'),{code:'42501'});
    await db.exec('RESET ROLE; UPDATE kolium_session_pilot.pilot_control SET enabled=true; SET ROLE authenticated');
    await db.exec("SELECT set_config('fixture.uid','guest',false)");
    assert.equal((await db.query('SELECT public.pilot_verify_invited_session() AS owner')).rows[0].owner,null);
    await assert.rejects(()=>make('not invited'),{code:'42501'});
    await assert.rejects(()=>db.query('SELECT public.pilot_issue_via_session($1)',[randomBytes(32).toString('hex')]),{code:'42501'});
    await assert.rejects(()=>db.query("INSERT INTO kolium_session_pilot.pilot_allowed VALUES ('guest')"),{code:'42501'});
    await db.exec("SELECT set_config('fixture.uid','alice',false)");
    await assert.rejects(()=>make('wrong owner',bobFp),{code:'42501'});
    await assert.rejects(()=>make('no write',readOnlyFp),{code:'42501'});
    await assert.rejects(()=>make('expired',expiredFp),{code:'42501'});
    assert.equal((await db.query('SELECT public.pilot_verify_invited_session() AS owner')).rows[0].owner,'alice');
    const alice=(await make('first')).rows[0].id;
    assert.equal((await make('first')).rows[0].id,alice);
    await assert.rejects(()=>make('different'),{code:'22023'});
    await db.query('UPDATE kolium_session_pilot.pilot_tokens SET revoked_at=now() WHERE fingerprint=$1',[aliceFp]);
    await assert.rejects(()=>db.query('UPDATE kolium_session_pilot.pilot_tokens SET revoked_at=NULL WHERE fingerprint=$1',[aliceFp]),{code:'42501'});
    await assert.rejects(()=>make('first'),{code:'42501'});
    assert.deepEqual((await db.query('SELECT title FROM tasks')).rows,[{title:'first'}]);
    await db.exec("SELECT set_config('fixture.uid','bob',false)");
    assert.equal((await db.query('SELECT title FROM tasks')).rows.length,0);
    assert.notEqual((await make('second',bobFp)).rows[0].id,alice);
    assert.deepEqual((await db.query('SELECT title FROM tasks')).rows,[{title:'second'}]);
    const integrationToken='kolium_pilot_'+randomBytes(32).toString('base64url');
    const integrationFp=createHash('sha256').update(integrationToken).digest('hex');
    assert.equal((await db.query('SELECT public.pilot_revoke_via_session($1) AS revoked',[aliceFp])).rows[0].revoked,false);
    await db.query('SELECT public.pilot_issue_via_session($1)',[integrationFp]);
    await db.query('SELECT public.pilot_issue_via_session($1)',[randomBytes(32).toString('hex')]);
    await assert.rejects(()=>db.query('SELECT public.pilot_issue_via_session($1)',[randomBytes(32).toString('hex')]),{code:'23514'});
    const origin='https://fixture.invalid';
    const bridge=makeSessionLeaseLab({enabled:true,expectedOrigin:origin,invitedOwners:['bob'],
      verifySession:async({session})=>session==='fictional-bob' ? {owner:'bob',origin,expiry:Date.now()+60_000} : null,
      createTask:async({session,title,fingerprint,requestId})=>{
        assert.equal(session,'fictional-bob');
        return (await db.query('SELECT public.pilot_create_via_session($1,$2,$3) AS id',[requestId,title,fingerprint])).rows[0].id;
      }});
    await bridge.bind({fingerprint:integrationFp,providerSession:'fictional-bob'});
    const command={token:integrationToken,title:'through bridge',requestId:randomUUID()};
    const created=await bridge.create(command); assert.match(created.taskId,/^[0-9]+$/);
    await db.exec('RESET ROLE; UPDATE kolium_session_pilot.pilot_control SET enabled=false; SET ROLE authenticated');
    await assert.rejects(()=>bridge.create({...command,requestId:randomUUID()}));
    assert.equal((await db.query('SELECT public.pilot_revoke_via_session($1) AS revoked',[integrationFp])).rows[0].revoked,true);
    await db.exec('RESET ROLE; UPDATE kolium_session_pilot.pilot_control SET enabled=true; SET ROLE authenticated');
    await assert.rejects(()=>bridge.create(command));
    assert.deepEqual((await db.query("SELECT title FROM tasks WHERE title='through bridge'")).rows,[{title:'through bridge'}]);
  } finally {await db.close();}
});
