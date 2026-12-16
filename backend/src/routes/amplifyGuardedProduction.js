const express = require('express');
const {createClient}=require('@aws-amplifygen3/backend-client-js');
const {S3Client}=require('@aws-sdk/client-s3');
const {registerGuardedFiles}=require('./koliumGuardedFiles');

function createAmplifyGuardedProduction(env=process.env){
    const router=express.Router();
    const {AMPLIFY_BACKEND_URL:url,AMPLIFY_BACKEND_PUBLISHABLE_KEY:key,
        AMPLIFY_BACKEND_BRANCH_ARN:branch,BUCKET_NAME:bucket,BUCKET_REGION:region}=env;
    if(!url||!key||!/:app\/kolium-migration-preview\/environment\/production\/branch\/production$/.test(branch??'')||
        !/^kolium-production-files-[a-f0-9]{12}$/.test(bucket??'')||region!=='us-east-2'){
        router.use((_req,res)=>res.sendStatus(503));return router;
    }
    router.use(express.json({limit:'8kb',inflate:false}));
    const client=token=>createClient(url,key,{webTokenProvider:()=>token});
    async function lookup(t,id){
        const result=await client(t).from('tasks').select('user_id,attachment_epoch').eq('id',id).maybeSingle();
        if(result.status===401||result.status===403)return null;
        if(result.error)throw new Error('Task lookup unavailable');
        return result.data?{owner:result.data.user_id,epoch:String(result.data.attachment_epoch)}:null;
    }
    registerGuardedFiles(router,{bucket,namespace:'production',storage:new S3Client({region}),secureState:{
        lookup,
        async list(token,id){
            if(!await lookup(token,id))return null;
            const {data,error}=await client(token).rpc('kolium_fixture_files_list',{p_task:id});
            if(error)throw new Error('Zip list unavailable');
            return (data??[]).map(x=>({...x,epoch:String(x.epoch)}));
        },
        async commit(token,task,epoch,id,bytes){
            const {data,error}=await client(token).rpc('kolium_fixture_file_commit',{
                p_task:task,p_epoch:epoch,p_id:id,p_bytes:bytes
            });
            if(error)throw new Error('Confirmation unavailable');
            return data===true;
        }
    }});
    return router;
}
module.exports={createAmplifyGuardedProduction};
