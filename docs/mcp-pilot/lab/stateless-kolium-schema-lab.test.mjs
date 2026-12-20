import { PGlite } from '@electric-sql/pglite';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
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
  const projectRoot=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
  for(const f of (await readdir(resolve(projectRoot,'amplify-schema'))).filter(x=>x.endsWith('.sql')).sort())
    await db.exec(await readFile(resolve(projectRoot,'amplify-schema',f),'utf8'));
  const migrationDir=resolve(projectRoot,'migrations');
  const schemaFiles=new Set((await readdir(resolve(projectRoot,'amplify-schema'))).filter(x=>x.endsWith('.sql')));
  for(const f of (await readdir(migrationDir)).filter(x=>x.endsWith('.sql')&&!schemaFiles.has(x)).sort())
    await db.exec(await readFile(resolve(migrationDir,f),'utf8'));
  const headers=(fingerprint,requestKey)=>db.query("SELECT set_config('request.headers',$1,false)",[
    JSON.stringify({'x-kolium-mcp-fingerprint':fingerprint,'x-kolium-mcp-request-key':requestKey})]);
  const create=(owner,title,key)=>db.query('INSERT INTO public.tasks(user_id,title,status,mcp_request_key,mcp_request_title) VALUES ($1,$2,\'Open\',$3,$2) RETURNING id,mcp_request_title',[owner,title,key]);
  await db.exec('SET ROLE authenticated; SELECT set_config(\'fixture.uid\',\'alice\',false)');
  await assert.rejects(db.query("INSERT INTO public.personal_access_tokens(user_id,name,token_prefix,token_hash,expires_at) VALUES ('alice','off','kolium_pilot_',$1,now()+interval '90 seconds')",[digest]));
  await db.exec('RESET ROLE; UPDATE kolium_private.mcp_pilot_settings SET enabled=true; SET ROLE authenticated');
  const tokenB=randomBytes(32).toString('hex'), digestB=createHash('sha256').update(tokenB).digest('hex');
  await db.query("INSERT INTO public.personal_access_tokens(user_id,name,token_prefix,token_hash,expires_at) VALUES ('alice','agent-a','kolium_pilot_', $1, now()+interval '90 seconds'), ('alice','agent-b','kolium_pilot_', $2, now()+interval '90 seconds')",[digest,digestB]);
  await db.exec('RESET ROLE');
  const tokenRows=await db.query('SELECT id,name,token_prefix FROM public.personal_access_tokens ORDER BY name');
  const tokenAId=tokenRows.rows[0].id, tokenBId=tokenRows.rows[1].id;
  await db.exec('SET ROLE anon');
  await headers(digest,createHash('sha256').update(randomUUID()).digest('hex'));
  await assert.rejects(create('alice','Default off',createHash('sha256').update(randomUUID()).digest('hex')));
  await db.exec('RESET ROLE; SET ROLE anon');
  const requestKey=createHash('sha256').update(tokenRows.rows[0].id+'\0'+randomUUID()).digest('hex');
  await headers(digest,requestKey);
  await assert.rejects(create('alice','Missing request key',null));
  await assert.rejects(create('bob','Wrong account',requestKey));
  const created=await create('alice','First worker',requestKey);
  await db.exec('RESET ROLE; SET ROLE anon');
  await headers(digest,requestKey);
  const receipt=await db.query('SELECT id,mcp_request_title FROM public.tasks WHERE mcp_request_key=$1',[requestKey]);
  assert.equal(receipt.rows[0].id,created.rows[0].id);
  assert.equal(receipt.rows[0].mcp_request_title,'First worker');
  await assert.rejects(db.query('SELECT title FROM public.tasks'));
  await assert.rejects(db.query("INSERT INTO public.tasks(user_id,title,status) VALUES ('alice','No request id','Open')"));
  await assert.rejects(create('alice','Conflicting title',requestKey),{code:'23505'});
  await db.exec('RESET ROLE; SET ROLE authenticated; SELECT set_config(\'fixture.uid\',\'alice\',false)');
  await db.query("UPDATE public.personal_access_tokens SET revoked_at=now() WHERE id=$1",[tokenAId]);
  await db.exec('RESET ROLE; SET ROLE anon');
  await headers(digest,requestKey);
  await assert.rejects(create('alice','Revoked',requestKey));
  const nextKey=createHash('sha256').update(tokenB+'\0'+randomUUID()).digest('hex');
  await headers(digestB,nextKey);
  await create('alice','Second agent still works',nextKey);
  await db.exec('RESET ROLE');
  await db.query('UPDATE public.personal_access_tokens SET expires_at=clock_timestamp() WHERE id=$1',[tokenBId]);
  await db.exec('SET ROLE anon');
  const expiredKey=createHash('sha256').update(randomUUID()).digest('hex');
  await headers(digestB,expiredKey);
  await assert.rejects(create('alice','Expired',expiredKey));
  await db.exec('RESET ROLE; UPDATE kolium_private.mcp_pilot_settings SET enabled=false; SET ROLE anon');
  await headers(digest,createHash('sha256').update(randomUUID()).digest('hex'));
  await assert.rejects(create('alice','Paused',createHash('sha256').update(randomUUID()).digest('hex')));
  await db.exec("RESET ROLE; SET ROLE authenticated; SELECT set_config('fixture.uid','bob',false);");
  assert.equal((await db.query('SELECT id FROM public.tasks')).rows.length,0);
  await db.exec("SELECT set_config('fixture.uid','alice',false);");
  assert.deepEqual((await db.query('SELECT user_id AS owner_id,title FROM public.tasks ORDER BY title')).rows,
    [{owner_id:'alice',title:'First worker'},{owner_id:'alice',title:'Second agent still works'}]);
 } finally {await db.close();}
});
