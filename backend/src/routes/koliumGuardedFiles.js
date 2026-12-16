const { randomUUID } = require('node:crypto');
const { createPresignedPost } = require('@aws-sdk/s3-presigned-post');
const { GetObjectCommand, HeadObjectCommand, PutObjectCommand, ListObjectsV2Command } = require('@aws-sdk/client-s3');

const max=10*1024*1024, chunk=1024*1024;
const idPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\/[A-Za-z0-9._-]{1,120}$/;
const epochPattern=/^(?:0|[1-9][0-9]{0,17})$/;
const notFound=error=>error?.$metadata?.httpStatusCode===404||['NoSuchKey','NotFound'].includes(error?.name);
const filename=id=>id.slice(id.indexOf('/')+1);
const record=(id,bytes)=>({id,filename:filename(id),bytes});
const validLength=n=>Number.isSafeInteger(n)&&n>=1&&n<=max;

// secureState validates the task/session, and commits managed files in the same
// DB transaction/lock as the trash epoch check. Storage objects alone grant nothing.
function registerGuardedFiles(router,{bucket,storage,secureState,signPost=createPresignedPost,namespace='preview'}) {
    if (!["preview","production"].includes(namespace)) throw new Error("Invalid storage namespace");
    const scope=async(req,res,next)=>{
        res.set({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
        const token=req.get('X-Kolium-Session');
        if (!token||token.length>4096||!/^[-\w]+\.[-\w]+\.[-\w]+$/.test(token)) return res.sendStatus(401);
        const id=req.params.task;
        if(!/^[1-9][0-9]{0,17}$/.test(id)) return res.sendStatus(404);
        try {
            const task=await secureState.lookup(token,id);
            if (!task||!/^[A-Za-z0-9_-]{1,128}$/.test(task.owner)||!epochPattern.test(task.epoch)) return res.sendStatus(404);
            res.locals.access={...task,token,id,root:namespace+'/'+task.owner+'/'+id+'/'};
            next();
        } catch { res.sendStatus(503); }
    };
    router.post('/:task/files/request',scope,async(req,res)=>{
        const a=res.locals.access;
        const name=typeof req.body?.filename==='string'?req.body.filename.replace(/[^A-Za-z0-9._-]/g,'_').slice(-120):'';
        const bytes=req.body?.bytes;
        if(!name||['.','..'].includes(name)||!validLength(bytes))return res.sendStatus(400);
        const id=randomUUID()+'/'+name;
        const Key=a.root+'guarded-pending/'+a.epoch+'/'+id;
        try{
            const plan=await signPost(storage,{Bucket:bucket,Key,Expires:120,
                Fields:{'Content-Type':'application/octet-stream','x-amz-server-side-encryption':'AES256'},
                Conditions:[['content-length-range',bytes,bytes],
                    {'Content-Type':'application/octet-stream'},{'x-amz-server-side-encryption':'AES256'}]});
            return res.status(201).json({id,epoch:a.epoch,...plan});
        }catch{return res.sendStatus(503);}
    });
    router.post('/:task/files/confirm',scope,async(req,res)=>{
        const a=res.locals.access,{id,bytes,epoch}=req.body??{};
        if(typeof id!=='string'||!idPattern.test(id)||!validLength(bytes))return res.sendStatus(400);
        if(epoch!==a.epoch)return res.sendStatus(409);
        const pending=a.root+'guarded-pending/'+epoch+'/'+id;
        const final=a.root+'guarded-files/'+epoch+'/'+id;
        try {
            const info=await storage.send(new HeadObjectCommand({Bucket:bucket,Key:pending}));
            if(info.ContentLength!==bytes||!info.ETag)return res.sendStatus(409);
            const draft=await storage.send(new GetObjectCommand({Bucket:bucket,Key:pending,IfMatch:info.ETag}));
            if(draft.ContentLength!==bytes||!draft.Body){draft.Body?.destroy?.();return res.sendStatus(409);}
            const data=await draft.Body.transformToByteArray();
            if(data.length!==bytes)return res.sendStatus(409);
            try {
                await storage.send(new PutObjectCommand({Bucket:bucket,Key:final,Body:data,ContentLength:bytes,
                    IfNoneMatch:'*',ContentType:'application/octet-stream',ServerSideEncryption:'AES256',CacheControl:'private, no-store'}));
            } catch(e) {
                if(e?.$metadata?.httpStatusCode!==412)return res.sendStatus(503);
                const current=await storage.send(new HeadObjectCommand({Bucket:bucket,Key:final}));
                if(current.ContentLength!==bytes||!current.ETag)return res.sendStatus(409);
            }
            // A late write can leave a private object, but only this DB commit can publish it.
            if(!await secureState.commit(a.token,a.id,epoch,id,bytes))return res.sendStatus(409);
            return res.status(201).json(record(id,bytes));
        }catch(e){return res.sendStatus(notFound(e)?409:503);}
    });
    router.get('/:task/files',scope,async(_req,res)=>{
        const a=res.locals.access;
        try {
            const committed=await secureState.list(a.token,a.id);
            if(!committed)return res.sendStatus(404);
            const legacy=await storage.send(new ListObjectsV2Command({Bucket:bucket,Prefix:a.root+'files/',MaxKeys:100}));
            if(legacy.IsTruncated)return res.sendStatus(409);
            const ready=committed.filter(x=>idPattern.test(x.id)&&validLength(x.bytes)).map(x=>record(x.id,x.bytes));
            for(const x of legacy.Contents??[]) {
                const id=x.Key.slice((a.root+'files/').length);
                if(idPattern.test(id)&&validLength(x.Size)&&!ready.some(y=>y.id===id))ready.push(record(id,x.Size));
            }
            const current=await secureState.lookup(a.token,a.id);
            if(!current||current.owner!==a.owner||current.epoch!==a.epoch)return res.sendStatus(404);
            return res.json(ready);
        }catch{return res.sendStatus(503);}
    });
    router.post('/:task/files/read',scope,async(req,res)=>{
        const a=res.locals.access,{id,offset=0,etag}=req.body??{};
        if(typeof id!=='string'||!idPattern.test(id)||!Number.isSafeInteger(offset)||offset<0||offset>=max||
            (offset!==0&&(typeof etag!=='string'||!/^"[a-f0-9-]{1,90}"$/i.test(etag))))return res.sendStatus(400);
        try {
            const committed=await secureState.list(a.token,a.id);
            if(!committed)return res.sendStatus(404);
            const found=committed.find(x=>x.id===id);
            if(found&&!epochPattern.test(found.epoch))return res.sendStatus(503);
            const Key=a.root+(found?'guarded-files/'+found.epoch+'/':'files/')+id;
            const info=await storage.send(new HeadObjectCommand({Bucket:bucket,Key}));
            if(!validLength(info.ContentLength)||!/^"[a-f0-9-]{1,90}"$/i.test(info.ETag??'')||offset>=info.ContentLength)return res.sendStatus(404);
            if(etag&&etag!==info.ETag)return res.sendStatus(409);
            const end=Math.min(offset+chunk,info.ContentLength)-1;
            const object=await storage.send(new GetObjectCommand({Bucket:bucket,Key,IfMatch:info.ETag,Range:'bytes='+offset+'-'+end}));
            if(object.ContentLength!==end-offset+1||!object.Body){object.Body?.destroy?.();return res.sendStatus(502);}
            const data=await object.Body.transformToByteArray();
            const current=await secureState.lookup(a.token,a.id);
            if(!current||current.owner!==a.owner||current.epoch!==a.epoch)return res.sendStatus(404);
            if(data.length!==end-offset+1)return res.sendStatus(502);
            return res.set({'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="'+filename(id)+'"',
                'X-Kolium-Artifact-Size':String(info.ContentLength),'ETag':info.ETag}).status(200).send(Buffer.from(data));
        }catch(e){return res.sendStatus(notFound(e)?404:e?.$metadata?.httpStatusCode===412?409:503);}
    });
}
module.exports={registerGuardedFiles};
