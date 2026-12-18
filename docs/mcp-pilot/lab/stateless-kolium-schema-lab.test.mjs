import { PGlite } from '@electric-sql/pglite';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {test} from 'node:test';

test('Kolium migrations preserve account isolation for stateless create-only calls', async()=>{
 const db=new PGlite(), token=randomBytes(32).toString('hex');
 const digest=createHash('sha256').update(token).digest('hex');
 try {
  await db.exec(`
    CREATE ROLE anon NOLOGIN NOBYPASSRLS;
    CREATE ROLE authenticated NOLOGIN NOBYPASSRLS;
    CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO authenticated,anon;
    CREATE TABLE auth."user"(id text PRIMARY KEY);
    INSERT INTO auth."user" VALUES ('alice'),('bob');
    CREATE FUNCTION auth.uid() RETURNS text LANGUAGE sql AS
     'SELECT NULLIF(current_setting(''fixture.uid'',true),'''')';
  `);
  for(const f of (await readdir('../../../amplify-schema')).filter(x=>x.endsWith('.sql')).sort())
    await db.exec(await readFile('../../../amplify-schema/'+f,'utf8'));
  await db.exec(`
    CREATE SCHEMA private_fixture;
    CREATE TABLE private_fixture.control (singleton boolean PRIMARY KEY CHECK(singleton), enabled boolean NOT NULL DEFAULT false);
    INSERT INTO private_fixture.control(singleton) VALUES(true);
    CREATE TABLE private_fixture.capability (fingerprint text PRIMARY KEY, owner_id text NOT NULL, expires timestamptz NOT NULL, revoked boolean NOT NULL DEFAULT false);
    ALTER TABLE private_fixture.capability ENABLE ROW LEVEL SECURITY;
    GRANT USAGE ON SCHEMA private_fixture TO anon;
    GRANT SELECT (enabled) ON private_fixture.control TO anon;
    GRANT SELECT (owner_id) ON private_fixture.capability TO anon;
    CREATE POLICY active_capability ON private_fixture.capability FOR SELECT TO anon USING (
      fingerprint = encode(sha256(convert_to((nullif(current_setting('request.headers',true),'')::jsonb)->>'x-fixture-capability','UTF8')),'hex')
      AND expires > statement_timestamp() AND NOT revoked
      AND EXISTS(SELECT 1 FROM private_fixture.control WHERE enabled)
    );
    ALTER TABLE public.tasks ADD COLUMN fixture_request uuid;
    CREATE UNIQUE INDEX fixture_one_task_per_request ON public.tasks(user_id,fixture_request) WHERE fixture_request IS NOT NULL;
    GRANT INSERT (user_id,title,fixture_request) ON public.tasks TO anon;
    CREATE POLICY create_only ON public.tasks FOR INSERT TO anon WITH CHECK (
      fixture_request IS NOT NULL AND length(title) BETWEEN 1 AND 200 AND EXISTS (SELECT 1 FROM private_fixture.capability c WHERE c.owner_id=tasks.user_id)
    );`);
  await db.query("INSERT INTO private_fixture.capability VALUES ($1,'alice',now()+interval '90 seconds',false)",[digest]);
  const create=(owner,t,id=randomUUID())=>db.query('INSERT INTO public.tasks(user_id,title,fixture_request) VALUES ($1,$2,$3)',[owner,t,id]);
  const headers=(t)=>db.query("SELECT set_config('request.headers',$1,false)",[JSON.stringify(t?{'x-fixture-capability':t}:{})]);
  await db.exec('SET ROLE anon');
  await headers();
  await assert.rejects(create('alice','No token'));
  await headers(token);
  await assert.rejects(create('alice','Default off'));
  await db.exec('RESET ROLE; UPDATE private_fixture.control SET enabled=true; SET ROLE anon');
  await assert.rejects(create('bob','Wrong account'));
  await assert.rejects(db.query('SELECT * FROM public.tasks'));
  await assert.rejects(db.query("INSERT INTO public.tasks(user_id,title,status) VALUES ('alice','No extra columns','Completed')"));
  const firstRequest=randomUUID();
  await assert.rejects(create('alice','Missing request ID',null));
  await create('alice','First worker',firstRequest);
  await db.exec('RESET ROLE; RESET request.headers; SET ROLE anon;');
  await headers(token);
  await assert.rejects(create('alice','First worker',firstRequest),{code:'23505'});
  await assert.rejects(create('alice','Different payload',firstRequest),{code:'23505'});
  await create('alice','Fresh request');
  await db.exec('RESET ROLE; UPDATE private_fixture.control SET enabled=false; SET ROLE anon;');
  await assert.rejects(create('alice','Paused'));
  await assert.rejects(db.exec('UPDATE private_fixture.control SET enabled=true'));
  await db.exec('RESET ROLE; UPDATE private_fixture.control SET enabled=true; UPDATE private_fixture.capability SET expires=clock_timestamp(); SET ROLE anon;');
  await assert.rejects(create('alice','Expired'));
  await db.exec("RESET ROLE; UPDATE private_fixture.capability SET revoked=true,expires=now()+interval '90 seconds'; SET ROLE anon;");
  await headers(token);
  await assert.rejects(create('alice','Revoked'));
  await db.exec("RESET ROLE; SET ROLE authenticated; SELECT set_config('fixture.uid','bob',false);");
  assert.equal((await db.query('SELECT id FROM public.tasks')).rows.length,0);
  await db.exec("SELECT set_config('fixture.uid','alice',false);");
  assert.deepEqual((await db.query('SELECT user_id AS owner_id,title FROM public.tasks ORDER BY title')).rows,
    [{owner_id:'alice',title:'First worker'},{owner_id:'alice',title:'Fresh request'}]);
 } finally {await db.close();}
});
