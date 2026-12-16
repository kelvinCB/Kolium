// Isolated production entrypoint. Never load the legacy Supabase app or preview storage.
const express = require('express');
const { createPreviewAvatar } = require('./routes/amplifyAvatar');
const { createAmplifyGuardedProduction } = require('./routes/amplifyGuardedProduction');

const { createAmplifyAi } = require('./routes/amplifyAi');
const { createDraftAiS3Budget } = require('./routes/draftAiS3Budget.cjs');
const { S3Client, GetObjectCommand, PutObjectCommand } = require('@aws-sdk/client-s3');

const app = express();
app.disable('x-powered-by');
const { AMPLIFY_BACKEND_BRANCH_ARN: branch, AMPLIFY_BACKEND_URL: url, AMPLIFY_BACKEND_PUBLISHABLE_KEY: key,
    BUCKET_NAME: bucket, BUCKET_REGION: region } = process.env;
const ready = /:app\/kolium-migration-preview\/environment\/production\/branch\/production$/.test(branch || '') &&
    /^kolium-production-files-[0-9a-f]{12}$/.test(bucket || '') && region === 'us-east-2' &&
    Boolean(url && key);
const aiReady = ready && process.env.KOLIUM_ENABLE_AI === '1' && /^sk-[A-Za-z0-9_-]+$/.test(process.env.OPENAI_API_KEY || '');
app.get('/api/health', (_req, res) => {
    res.set('Cache-Control','no-store').status(ready ? 200 : 503)
        .json({status:ready ? 'healthy' : 'missing_configuration', mode:'private-production', storage:ready ? 'private' : 'disabled', ai:aiReady ? 'enabled' : 'disabled', guardedFiles:ready});
});
if (ready) {
    const reserveDraftBudget = aiReady && process.env.KOLIUM_ENABLE_DRAFT_AI === '1'
        ? createDraftAiS3Budget({client:new S3Client({region,maxAttempts:1}),bucket,GetObjectCommand,PutObjectCommand})
        : undefined;
    app.use('/api/preview/ai', createAmplifyAi(process.env,{reserveDraftBudget}));
    app.use('/api/preview/avatars', createPreviewAvatar(process.env, {namespace:'production'}));
    app.use('/api/preview/attachments', createAmplifyGuardedProduction());
}
app.listen(Number(process.env.PORT || 3001), process.env.HOST || '127.0.0.1');
