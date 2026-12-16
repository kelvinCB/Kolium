'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Readable}=require('node:stream');
const {createDraftAiS3Budget}=require('./draftAiS3Budget.cjs');
class Get { constructor(input){this.input=input;} }
class Put extends Get {}
const error=code=>Object.assign(new Error(String(code)),{$metadata:{httpStatusCode:code}});
const make=send=>createDraftAiS3Budget({client:{send},GetObjectCommand:Get,PutObjectCommand:Put,
    bucket:'kolium-preview-files-123abc123abc',sleep:async()=>{}});
const reserveDay=(reserve,owner,bucket='image')=>reserve({owner,bucket,today:123});

test('concurrent workers share global quota and owner quota',async()=>{
    let stored,sequence=0;
    const send=async command=>{
        const x=command.input;
        assert.equal(x.Key,'internal/kolium/draft-ai-budget/v1/123/image.json');
        if(!(command instanceof Put)){
            if(!stored)throw error(404);
            return {ETag:stored.etag,ContentLength:stored.data.length,Body:Readable.from([stored.data])};
        }
        if(stored ? x.IfMatch!==stored.etag : x.IfNoneMatch!=='*')throw error(412);
        stored={etag:'"'+(++sequence)+'"',data:x.Body};
    };
    const a=make(send),b=make(send);
    const owners=['aaa','aaa','aaa','bbb','bbb','ccc','ddd'];
    const result=await Promise.allSettled(owners.map((owner,i)=>reserveDay(i%2?a:b,owner)));
    const ledger=JSON.parse(stored.data);
    assert.equal(ledger.total,5);
    assert.ok(ledger.owners.aaa<=2);
    assert.equal(result.filter(x=>x.value==='reserved').length,5);
});
test('conditional create is bounded when writes race',async()=>{
    let reads=0,writes=0;
    const reserve=make(async command=>{
        if(!(command instanceof Put)){reads++;throw error(404);}
        writes++;assert.equal(command.input.IfNoneMatch,'*');assert.equal(command.input.IfMatch,undefined);
        throw error(412);
    });
    await assert.rejects(reserveDay(reserve,'aaa'),/contention/);
    assert.equal(reads,6);assert.equal(writes,6);
});
test('excess body, incorrect counters or a malformed packet cannot write',async()=>{
    for(const [length,data] of [[88,'{}'],[100000,'{}'],[2,'{}'],[2,'{}xxx']]){
        let writes=0;
        const reserve=make(async command=>{
            if(command instanceof Put)writes++;
            return {ETag:'"aaa"',ContentLength:length,Body:Readable.from([Buffer.from(data)])};
        });
        await assert.rejects(reserveDay(reserve,'aaa'));
        assert.equal(writes,0);
    }
});
test('ambiguous write cannot be retried',async()=>{
    let attempts=0;
    const reserve=make(async command=>{
        if(!(command instanceof Put))throw error(404);
        attempts++;throw error(503);
    });
    await assert.rejects(reserveDay(reserve,'aaa'),/503/);assert.equal(attempts,1);
});

test('a denied read is not a missing key and never writes',async()=>{
    let attempts=0;
    const reserve=make(async command=>{if(command instanceof Put)attempts++;throw error(403);});
    await assert.rejects(reserveDay(reserve,'aaa'),/403/);assert.equal(attempts,0);
});
