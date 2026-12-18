import { PGlite } from '@electric-sql/pglite';
import {createHash,randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import {test} from 'node:test';

test('an isolated database enforces create-only access across independent sessions', async()=>{
 const db=new PGlite(), token=randomBytes(32).toString('hex');
 const digest=createHash('sha256').update(token).digest('hex');
 try {
  await db.exec(`
    CREATE ROLE anon NOLOGIN NOBYPASSRLS;
    CREATE SCHEMA private_fixture;
    CREATE TABLE private_fixture.capability (fingerprint text PRIMARY KEY, owner_id text NOT NULL, expires timestamptz NOT NULL, revoked boolean NOT NULL DEFAULT false);
    ALTER TABLE private_fixture.capability ENABLE ROW LEVEL SECURITY;
    GRANT USAGE ON SCHEMA private_fixture TO anon;
    GRANT SELECT (owner_id) ON private_fixture.capability TO anon;
    CREATE POLICY active_capability ON private_fixture.capability FOR SELECT TO anon USING (
      fingerprint = encode(sha256(convert_to((nullif(current_setting('request.headers',true),'')::jsonb)->>'x-fixture-capability','UTF8')),'hex')
      AND expires > statement_timestamp() AND NOT revoked
    );
    CREATE TABLE public.fixture_tasks (owner_id text NOT NULL, title text NOT NULL);
    ALTER TABLE public.fixture_tasks ENABLE ROW LEVEL SECURITY;
    GRANT INSERT (owner_id,title) ON public.fixture_tasks TO anon;
    CREATE POLICY create_only ON public.fixture_tasks FOR INSERT TO anon WITH CHECK (
      length(title) BETWEEN 1 AND 200 AND EXISTS (SELECT 1 FROM private_fixture.capability c WHERE c.owner_id=fixture_tasks.owner_id)
    );`);
  await db.query("INSERT INTO private_fixture.capability VALUES ($1,'alice',now()+interval '90 seconds',false)",[digest]);
  const create=(owner,t)=>db.query('INSERT INTO public.fixture_tasks VALUES ($1,$2)',[owner,t]);
  const headers=(t)=>db.query("SELECT set_config('request.headers',$1,false)",[JSON.stringify(t?{'x-fixture-capability':t}:{})]);
  await db.exec('SET ROLE anon');
  await headers();
  await assert.rejects(create('alice','No token'));
  await headers(token);
  await assert.rejects(create('bob','Wrong account'));
  await assert.rejects(db.query('SELECT * FROM public.fixture_tasks'));
  await create('alice','First worker');
  await db.exec('RESET ROLE; RESET request.headers; SET ROLE anon;');
  await headers(token);
  await create('alice','Fresh request');
  await db.exec('RESET ROLE; UPDATE private_fixture.capability SET revoked=true; SET ROLE anon;');
  await headers(token);
  await assert.rejects(create('alice','Revoked'));
  await db.exec('RESET ROLE;');
  assert.deepEqual((await db.query('SELECT owner_id,title FROM public.fixture_tasks ORDER BY title')).rows,
    [{owner_id:'alice',title:'First worker'},{owner_id:'alice',title:'Fresh request'}]);
 } finally {await db.close();}
});
