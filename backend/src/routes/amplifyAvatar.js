const express = require('express');
const { createClient } = require('@aws-amplifygen3/backend-client-js');
const { S3Client, GetObjectCommand, PutObjectCommand } = require('@aws-sdk/client-s3');

const LIMIT = 2 * 1024 * 1024;
const PNG = Buffer.from([137,80,78,71,13,10,26,10]);
const identity = /^[A-Za-z0-9_-]{1,128}$/;
function imageType(data) {
    if (!Buffer.isBuffer(data) || data.length < 16 || data.length > LIMIT) return null;
    if (data.length >= 33 && data.subarray(0,8).equals(PNG) &&
        data.readUInt32BE(8) === 13 && data.toString('ascii',12,16) === 'IHDR' &&
        data.readUInt32BE(16) > 0 && data.readUInt32BE(16) <= 4096 &&
        data.readUInt32BE(20) > 0 && data.readUInt32BE(20) <= 4096) return 'image/png';
    if (data[0] === 255 && data[1] === 216 && data[2] === 255 &&
        data[data.length-2] === 255 && data[data.length-1] === 217) return 'image/jpeg';
    return null;
}

function createPreviewAvatar(env=process.env, { makeBackend=createClient, makeStorage=region=>new S3Client({region}), namespace='preview' } = {}) {
    if (namespace!=='preview' && namespace!=='production') throw new Error('Invalid avatar namespace');
    const allowedBucket = namespace==='production'
        ? /^kolium-production-files-[a-f0-9]{12}$/ : /^kolium-preview-files-[a-f0-9]{12}$/;
    const router = express.Router();
    const { AMPLIFY_BACKEND_URL:url, AMPLIFY_BACKEND_PUBLISHABLE_KEY:key, BUCKET_NAME:bucket, BUCKET_REGION:region, AMPLIFY_BACKEND_BRANCH_ARN:branch }=env;
    let storage;
    async function authorize(req,res,next) {
        res.set('Cache-Control','private, no-store');
        res.set('X-Content-Type-Options','nosniff');
        if (!url || !key || !allowedBucket.test(bucket ?? '') || region!=='us-east-2' ||
            (namespace==='production' && !/:app\/kolium-migration-preview\/environment\/production\/branch\/production$/.test(branch ?? ''))) {
            return res.sendStatus(503);
        }
        const token=req.get('X-Kolium-Session'), owner=req.params.owner;
        if (!token || token.length>4096 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return res.sendStatus(401);
        if (!identity.test(owner)) return res.sendStatus(404);
        try {
            // Amplify validates the JWT and owner-select RLS. Never trust the owner from the path alone.
            const profile=await makeBackend(url,key,{webTokenProvider:()=>token})
                .from('profiles').select('id').eq('id',owner).maybeSingle();
            if (profile.status===401) return res.sendStatus(401);
            if (profile.error) return res.sendStatus(503);
            if (profile.data?.id!==owner) return res.sendStatus(404);
            res.locals.avatarKey=namespace+'/'+owner+'/avatar/current';
            storage ||= makeStorage(region);
            next();
        } catch { return res.sendStatus(503); }
    }
    router.put('/:owner',authorize,express.raw({type:'application/octet-stream',limit:LIMIT,inflate:false}),async(req,res)=>{
        const type=imageType(req.body);
        if (!type) return res.status(400).json({error:'Elige una imagen PNG o JPEG de hasta 2 MiB.'});
        try {
            await storage.send(new PutObjectCommand({Bucket:bucket,Key:res.locals.avatarKey,Body:req.body,
                ContentType:type,ContentLength:req.body.length,ServerSideEncryption:'AES256',CacheControl:'private, no-store'}));
            return res.sendStatus(204);
        } catch { return res.sendStatus(503); }
    });
    router.get('/:owner',authorize,async(_req,res)=>{
        try {
            const o=await storage.send(new GetObjectCommand({Bucket:bucket,Key:res.locals.avatarKey}));
            if(!Number.isSafeInteger(o.ContentLength) || o.ContentLength<1 || o.ContentLength>LIMIT) {
                o.Body?.destroy?.();
                return res.sendStatus(413);
            }
            const data=Buffer.from(await o.Body.transformToByteArray());
            const type=imageType(data);
            if (data.length!==o.ContentLength || type!==o.ContentType || !type) return res.sendStatus(422);
            return res.set({'Content-Type':type,'Content-Security-Policy':"default-src 'none'; sandbox"}).send(data);
        } catch (err) {
            if (err.name==='NoSuchKey' || err.$metadata?.httpStatusCode===404) return res.sendStatus(404);
            return res.sendStatus(503);
        }
    });
    router.use((err,_req,res,next)=>{
        if(err?.type==='entity.too.large') return res.sendStatus(413);
        if(err?.type==='encoding.unsupported') return res.sendStatus(415);
        next(err);
    });
    return router;
}
module.exports={ createPreviewAvatar };
