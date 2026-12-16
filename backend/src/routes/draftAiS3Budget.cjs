'use strict';

const prefix = 'internal/kolium/draft-ai-budget/v1/';
const ownerPattern = /^[A-Za-z0-9_-]{1,128}$/;
const limits = { text: [30,10], image: [5,2] };
const sizeCap = 6144;
const maxTries = 6;
const pause = ms => new Promise(resolve => setTimeout(resolve,ms));

function validate(ledger, day, mode) {
    const [globalMax,ownerMax] = limits[mode];
    if (ledger?.day !== day || ledger?.mode !== mode || ledger?.version !== 1 ||
        !Number.isSafeInteger(ledger.total) || ledger.total < 1 || ledger.total > globalMax ||
        !ledger.owners || typeof ledger.owners !== 'object' || Array.isArray(ledger.owners))
        throw new Error('Invalid quota ledger');
    const entries = Object.entries(ledger.owners);
    if (entries.length > globalMax ||
        entries.some(([id,n])=>!ownerPattern.test(id) || !Number.isSafeInteger(n) || n < 1 || n > ownerMax) ||
        entries.reduce((sum,[,n])=>sum+n,0) !== ledger.total) throw new Error('Invalid quota counters');
    return ledger;
}

function createDraftAiS3Budget({client, GetObjectCommand, PutObjectCommand, bucket, sleep=pause}) {
    if (typeof client?.send !== 'function' || typeof GetObjectCommand !== 'function' ||
        typeof PutObjectCommand !== 'function' || !/^kolium-(preview|production)-files-[a-f0-9]{12}$/.test(bucket??''))
        throw new Error('Invalid quota location');
    return async function reserve({owner,bucket:mode,today}) {
        if (!ownerPattern.test(owner??'') || !Object.hasOwn(limits,mode) || !Number.isSafeInteger(today) ||
            today < 0 || today > 100000) throw new Error('Invalid quota request');
        const key = {Bucket:bucket,Key:prefix+today+'/'+mode+'.json'};
        const [globalMax,ownerMax] = limits[mode];
        for(let i=0;i<maxTries;i++) {
            let read,ledger;
            try { read=await client.send(new GetObjectCommand(key)); }
            catch(error) {
                // Never treat a denied read as absence. Provisioning must allow
                // a trustworthy missing-key response in the reserved namespace.
                if(error?.$metadata?.httpStatusCode!==404) throw error;
            }
            if(read) {
                if(!/^"[a-f0-9-]{1,90}"$/i.test(read.ETag??'') || !Number.isSafeInteger(read.ContentLength) ||
                    read.ContentLength < 1 || read.ContentLength > sizeCap || !read.Body) {
                    read.Body?.destroy?.();
                    throw new Error('Invalid quota object');
                }
                const chunks=[]; let size=0;
                try {
                    for await (const raw of read.Body) {
                        const part=Buffer.from(raw); size+=part.length;
                        if(size>read.ContentLength) throw new Error('Invalid quota length');
                        chunks.push(part);
                    }
                } finally { if(size!==read.ContentLength) read.Body.destroy?.(); }
                if(size!==read.ContentLength) throw new Error('Invalid quota length');
                ledger=validate(JSON.parse(Buffer.concat(chunks).toString('utf8')),today,mode);
            } else ledger={version:1,day:today,mode,total:0,owners:{}};
            const count=Object.hasOwn(ledger.owners,owner)?ledger.owners[owner]:0;
            if(ledger.total>=globalMax || count>=ownerMax) return 'limit';
            const data=Buffer.from(JSON.stringify({...ledger,total:ledger.total+1,owners:{...ledger.owners,[owner]:count+1}}));
            if(data.length>sizeCap)throw new Error('Invalid next ledger size');
            try {
                await client.send(new PutObjectCommand({...key,Body:data,ContentLength:data.length,
                    ContentType:'application/json',ServerSideEncryption:'AES256',CacheControl:'private, no-store',
                    ...(read?{IfMatch:read.ETag}:{IfNoneMatch:'*'})}));
                return 'reserved';
            } catch(error) {
                if(![409,412].includes(error?.$metadata?.httpStatusCode)) throw error;
                if(i+1<maxTries) await sleep(10*(i+1)+Math.floor(Math.random()*20));
            }
        }
        throw new Error('Quota ledger contention');
    };
}
module.exports = { createDraftAiS3Budget };
