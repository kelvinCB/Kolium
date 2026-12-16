// Preview-only direct uploads. Ownership is checked by the parent router before every operation.
const { randomUUID } = require('node:crypto');
const { createPresignedPost } = require('@aws-sdk/s3-presigned-post');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const { GetObjectCommand, PutObjectCommand, HeadObjectCommand, ListObjectsV2Command } = require('@aws-sdk/client-s3');

const MAX = 10 * 1024 * 1024;
const expirySeconds = 120;
const keyPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\/[A-Za-z0-9._-]{1,120}$/;
const safeName = value => typeof value === 'string' ? value.replace(/[^A-Za-z0-9._-]/g, '_').slice(-120) : '';
const notFound = err => err?.$metadata?.httpStatusCode === 404 || ['NotFound','NoSuchKey'].includes(err?.name);

function registerMultiAttachments(router, authorizeTask, options) {
    const { bucket, storage, signPost = createPresignedPost, signDownload = getSignedUrl } = options;
    const prefix = res => res.locals.objectKey.slice(0, -'attachment'.length);
    const pending = (res, id) => prefix(res) + 'pending/' + id;
    const published = (res, id) => prefix(res) + 'files/' + id;
    const details = (id, bytes) => ({ id, filename: id.split('/')[1], bytes });

    router.post('/:task/files/request', authorizeTask, async (req, res) => {
        const filename = safeName(req.body?.filename);
        const bytes = req.body?.bytes;
        if (!filename || ['.','..'].includes(filename) || !Number.isSafeInteger(bytes) || bytes < 1 || bytes > MAX) {
            return res.status(400).json({error:'Elige un archivo de hasta 10 MiB.'});
        }
        const id = randomUUID() + '/' + filename;
        try {
            const {url, fields} = await signPost(storage(), {
                Bucket: bucket, Key: pending(res,id), Expires:expirySeconds,
                Fields: {'Content-Type':'application/octet-stream', 'x-amz-server-side-encryption':'AES256'},
                Conditions: [
                    ['content-length-range',bytes,bytes],
                    {'Content-Type':'application/octet-stream'},
                    {'x-amz-server-side-encryption':'AES256'},
                ],
            });
            return res.status(201).json({id,url,fields});
        } catch { return res.status(503).json({error:'No se pudo habilitar la subida.'}); }
    });

    router.post('/:task/files/confirm', authorizeTask, async (req, res) => {
        const {id, bytes} = req.body ?? {};
        if (typeof id !== 'string' || !keyPattern.test(id) || !Number.isSafeInteger(bytes) || bytes < 1 || bytes > MAX) {
            return res.status(400).json({error:'Archivo inválido.'});
        }
        const client = storage();
        const finalKey = published(res,id);
        async function confirmed() {
            const obj = await client.send(new HeadObjectCommand({Bucket:bucket, Key:finalKey}));
            return obj.ContentLength === bytes;
        }
        try {
            const draftKey = pending(res,id);
            const info = await client.send(new HeadObjectCommand({Bucket:bucket, Key:draftKey}));
            if (info.ContentLength !== bytes || !info.ETag) return res.status(409).json({error:'El tamaño del archivo no coincide.'});
            // The app transfers the bounded object within AWS; the browser request itself stays small.
            const draft = await client.send(new GetObjectCommand({Bucket:bucket, Key:draftKey, IfMatch:info.ETag}));
            if (draft.ContentLength !== bytes || !draft.Body) return res.status(409).json({error:'El archivo cambió.'});
            const data = await draft.Body.transformToByteArray();
            if (data.length !== bytes) return res.status(409).json({error:'El archivo está incompleto.'});
            await client.send(new PutObjectCommand({
                Bucket:bucket, Key:finalKey, Body:data, ContentLength:bytes, IfNoneMatch:'*',
                ContentType:'application/octet-stream', ServerSideEncryption:'AES256',
            }));
            return res.status(201).json(details(id,bytes));
        } catch (err) {
            if ([409,412].includes(err?.$metadata?.httpStatusCode) || notFound(err)) {
                try { if (await confirmed()) return res.status(200).json(details(id,bytes)); } catch {}
                return res.status(409).json({error:'La subida no se pudo confirmar.'});
            }
            return res.status(503).json({error:'No se pudo confirmar el archivo en S3.'});
        }
    });

    router.get('/:task/files', authorizeTask, async (_req, res) => {
        const root = published(res,'');
        try {
            const objects = await storage().send(new ListObjectsV2Command({Bucket:bucket, Prefix:root, MaxKeys:100}));
            if (objects.IsTruncated) return res.status(409).json({error:'La lista de archivos necesita paginación.'});
            const files = (objects.Contents ?? []).flatMap(object => {
                const id = object.Key?.startsWith(root) ? object.Key.slice(root.length) : '';
                return keyPattern.test(id) && Number.isSafeInteger(object.Size) && object.Size > 0 && object.Size <= MAX
                    ? [details(id,object.Size)] : [];
            });
            return res.json(files);
        } catch { return res.status(503).json({error:'No se pudieron listar los adjuntos de la tarea.'}); }
    });

    router.post('/:task/files/download', authorizeTask, async (req, res) => {
        const {id} = req.body ?? {};
        if (typeof id !== 'string' || !keyPattern.test(id)) return res.status(400).json({error:'Archivo inválido.'});
        const client = storage();
        const key = published(res,id);
        try {
            const object = await client.send(new HeadObjectCommand({Bucket:bucket, Key:key}));
            if (!Number.isSafeInteger(object.ContentLength) || object.ContentLength < 1 || object.ContentLength > MAX) {
                return res.status(404).json({error:'No hay un archivo válido.'});
            }
            const filename = id.split('/')[1];
            const url = await signDownload(client, new GetObjectCommand({
                Bucket:bucket, Key:key, ResponseContentDisposition:'attachment; filename="'+filename+'"',
                ResponseContentType:'application/octet-stream', ResponseCacheControl:'private, no-store',
            }), {expiresIn:60});
            return res.json({url, filename});
        } catch (err) {
            return res.status(notFound(err) ? 404 : 503).json({error:'No se pudo abrir ese archivo.'});
        }
    });
}

module.exports = { registerMultiAttachments };
