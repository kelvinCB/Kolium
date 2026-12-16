const express = require('express');
const { createClient } = require('@aws-amplifygen3/backend-client-js');
const { S3Client, PutObjectCommand, GetObjectCommand, HeadObjectCommand } = require('@aws-sdk/client-s3');

const { registerMultiAttachments } = require('./amplifyMultiAttachments');

const maxSize = 4 * 1024 * 1024;

// This router is mounted only by isolated Amplify entrypoints.
function createPreviewAttachments(env = process.env, { makeBackend = createClient, makeStorage = region => new S3Client({ region }), signPost, signDownload, namespace = 'preview', legacy = true } = {}) {
    if (!['production','preview'].includes(namespace)) throw new Error('Invalid attachment namespace');
    const router = express.Router();
    const { AMPLIFY_BACKEND_URL: url, AMPLIFY_BACKEND_PUBLISHABLE_KEY: key, BUCKET_NAME: bucket, BUCKET_REGION: region } = env;
    let storage;

    const authorizeTask = async (req, res, next) => {
        res.set('Cache-Control', 'private, no-store');
        if (!url || !key || !bucket || region !== 'us-east-2') return res.status(503).json({ error: 'Storage is not configured' });
        const token = req.get('X-Kolium-Session');
        if (!token || token.length > 4096 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) {
            return res.status(401).json({ error: 'Sign in' });
        }
        if (!/^[1-9][0-9]{0,17}$/.test(req.params.task)) return res.status(404).json({ error: 'Task not found' });
        try {
            // The managed Data API verifies the signed JWT and enforces task owner RLS.
            // Never derive the S3 owner from the URL or by decoding unverified token claims.
            const result = await makeBackend(url, key, { webTokenProvider: () => token })
                .from('tasks').select('user_id').eq('id', req.params.task).maybeSingle();
            if (result.status === 401) return res.status(401).json({ error: 'Sign in again' });
            if (result.error) return res.status(503).json({ error: 'Cannot verify access' });
            const owner = result.data?.user_id;
            if (typeof owner !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(owner)) {
                return res.status(404).json({ error: 'Task not found' });
            }
            res.locals.objectKey = [namespace, owner, req.params.task, 'attachment'].join('/');
            storage ||= makeStorage(region);
            return next();
        } catch {
            return res.status(503).json({ error: 'Cannot verify access' });
        }
    };

    registerMultiAttachments(router, authorizeTask, {bucket, storage: () => storage, signPost, signDownload});

    if (legacy) {
    router.put('/:task', authorizeTask, express.raw({ type: 'application/octet-stream', limit: maxSize }), async (req, res) => {
        if (!Buffer.isBuffer(req.body) || !req.body.length || req.body.length > maxSize) {
            return res.status(400).json({ error: 'Pick a file up to 4 MiB' });
        }
        const filename = (req.get('X-Kolium-Filename') || 'attachment').replace(/[^A-Za-z0-9._-]/g, '_').slice(-120) || 'attachment';
        try {
            await storage.send(new PutObjectCommand({
                Bucket: bucket, Key: res.locals.objectKey, Body: req.body,
                ContentType: 'application/octet-stream', Metadata: { filename },
                ServerSideEncryption: 'AES256',
            }));
            return res.status(201).json({ ok: true });
        } catch (error) {
            console.error('Preview attachment S3 write failed', error?.name);
            return res.status(503).json({ error: 'Could not save attachment' });
        }
    });

    router.head('/:task', authorizeTask, async (req, res) => {
        try {
            const object = await storage.send(new HeadObjectCommand({ Bucket: bucket, Key: res.locals.objectKey }));
            if (object.ContentLength > maxSize) return res.sendStatus(413);
            const safeName = (object.Metadata?.filename || 'attachment').replace(/[^A-Za-z0-9._-]/g, '_');
            return res.set({
                'X-Kolium-Filename': safeName,
                'X-Kolium-Size': String(object.ContentLength ?? 0)
            }).status(200).end();
        } catch (error) {
            const status = error.$metadata?.httpStatusCode;
            if (status === 404 || error.name === 'NotFound' || error.name === 'NoSuchKey') return res.sendStatus(404);
            // S3 may return 403 for missing objects when the role cannot list the bucket.
            // Do not request wider S3 permissions. Preserve this as unavailable, not missing.
            return res.sendStatus(503);
        }
    });

    router.get('/:task', authorizeTask, async (req, res) => {
        try {
            const object = await storage.send(new GetObjectCommand({ Bucket: bucket, Key: res.locals.objectKey }));
            if (object.ContentLength > maxSize) return res.status(413).json({ error: 'Attachment exceeds limit' });
            const safeName = (object.Metadata?.filename || 'attachment').replace(/[^A-Za-z0-9._-]/g, '_');
            const bytes = await object.Body.transformToByteArray();
            if (bytes.length > maxSize) return res.status(413).json({ error: 'Attachment exceeds limit' });
            return res.set({
                'Content-Type': 'application/octet-stream',
                'X-Content-Type-Options': 'nosniff',
                'Content-Disposition': 'attachment; filename="' + safeName + '"'
            }).send(Buffer.from(bytes));
        } catch (error) {
            if (error.name === 'NoSuchKey' || error.$metadata?.httpStatusCode === 404) {
                return res.status(404).json({ error: 'No attachment' });
            }
            console.error('Preview attachment S3 read failed', error?.name);
            return res.status(503).json({ error: 'Could not download attachment' });
        }
    });

    }
    router.use((error, req, res, next) => {
        if (error?.type === 'entity.too.large') return res.status(413).json({ error: 'Pick a file up to 4 MiB' });
        return next(error);
    });
    return router;
}

module.exports = { createPreviewAttachments };
