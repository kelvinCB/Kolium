const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const code = fs.readFileSync(require.resolve('./amplifyAi.js'), 'utf8');
function harness({enable=true,reserve='reserved',profile={data:{id:'real-owner'}},hasAdapter=true,reserveAdapter}={}) {
    const trace=[];
    let handler;
    let module={exports:{}};
    vm.runInNewContext(code,{module,Buffer,AbortSignal,fetch,require(name){
        if(name==='express') return {json(){},Router(){return {use(){},post(_path,_json,h){handler=h;}};}};
        if(name==='@aws-amplifygen3/backend-client-js') return {};
        throw new Error(name);
    }});
    const env={KOLIUM_ENABLE_AI:'1',KOLIUM_ENABLE_DRAFT_AI:enable?'1':'0',AMPLIFY_BACKEND_URL:'fake',AMPLIFY_BACKEND_PUBLISHABLE_KEY:'fake',OPENAI_API_KEY:'fake'};
    module.exports.createAmplifyAi(env,{
        makeBackend(_url,_key,{webTokenProvider}){
            assert.equal(webTokenProvider(),'abc.def.ghi');
            return {from(table){trace.push(table);return {select(){return {maybeSingle(){return profile;},eq(){return {maybeSingle(){return {data:{user_id:'real-owner'}};}};}};}};}};
        },
        reserveDraftBudget:hasAdapter ? async ({owner,bucket})=>{
            trace.push('reserve:'+owner+':'+bucket);
            if(reserveAdapter) return reserveAdapter({owner,bucket,today:123});
            if(reserve instanceof Error) throw reserve;
            return reserve;
        }:undefined,
        request: async (url)=>{trace.push(url);return {ok:true,json:async()=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'mock'}]}]})};},
    });
    return {
        trace,
        async run({ task='draft',mode='description',token='abc.def.ghi',body={input:'my task'}}={}) {
            let result;
            let response={status(code){result=code;return this;},sendStatus(code){result=code;},json(){result??=200;}};
            await handler({params:{task,mode},get(){return token;},body},response);
            return result;
        }
    };
}
test('disabled or no durable adapter cannot make draft calls',async()=>{
    for(const config of [{enable:false},{hasAdapter:false}]){
        let h=harness(config);assert.equal(await h.run(),404);assert.deepEqual(h.trace,[]);
    }
});
test('draft validates auth, mode, and does not take owner input',async()=>{
    let h=harness();
    assert.equal(await h.run({token:'invalid'}),401);
    assert.equal(await h.run({mode:'invalid'}),404);
    assert.equal(await h.run({body:{input:'ok',owner:'spoof'}}),400);
    assert.deepEqual(h.trace,[]);
});
test('profile missing, unauthenticated or malformed never calls upstream',async()=>{
    for(const [profile,status] of [[{data:null},404],[{status:401},401],[{data:{id:'../other'}},404],[{error:'outage'},503]]){
        let h=harness({profile});assert.equal(await h.run(),status);assert.deepEqual(h.trace,['profiles']);
    }
});
test('durable limit and failure never call upstream',async()=>{
    for(const [reserve,status] of [['limit',429],[null,503],[new Error('outage'),503]]){
        let h=harness({reserve});assert.equal(await h.run(),status);assert.deepEqual(h.trace,['profiles','reserve:real-owner:text']);
    }
});
test('draft requires owner-scoped profile then durable budget, never creates task',async()=>{
    let h=harness();
    assert.equal(await h.run(),200);
    assert.deepEqual(h.trace,['profiles','reserve:real-owner:text','https://api.openai.com/v1/responses']);
});
test('normal task behavior remains present when draft disabled',async()=>{
    let h=harness({enable:false,hasAdapter:false});
    assert.equal(await h.run({task:'123'}),200);
    assert.deepEqual(h.trace,['tasks','https://api.openai.com/v1/responses']);
});


test('two authenticated router workers share the same quota ledger before provider dispatch',async()=>{
    const {Readable}=require('node:stream');
    const {createDraftAiS3Budget}=require('./draftAiS3Budget.cjs');
    class Get{constructor(input){this.input=input;}}
    class Put extends Get{}
    let ledger,version=0;
    const failure=code=>Object.assign(new Error(String(code)),{$metadata:{httpStatusCode:code}});
    const client={async send(command) {
        if(!(command instanceof Put)){
            if(!ledger)throw failure(404);
            return {ETag:ledger.etag,ContentLength:ledger.body.length,Body:Readable.from([ledger.body])};
        }
        const request=command.input;
        if(ledger ? request.IfMatch!==ledger.etag : request.IfNoneMatch!=='*')throw failure(412);
        ledger={etag:'"'+(++version)+'"',body:request.Body};
    }};
    const config={client,GetObjectCommand:Get,PutObjectCommand:Put,bucket:'kolium-preview-files-123abc123abc',sleep:async()=>{}};
    const workers=Array.from({length:2},()=>harness({reserveAdapter:createDraftAiS3Budget(config)}));
    const responses=[];
    for(let i=0;i<7;i++) responses.push(...await Promise.all(workers.map(worker=>worker.run())));
    assert.equal(responses.filter(x=>x===200).length,10);
    assert.equal(responses.filter(x=>x===429).length,4);
    assert.equal(workers.flatMap(x=>x.trace).filter(x=>x.startsWith('https:')).length,10);
    assert.equal(JSON.parse(ledger.body).total,10);
});
