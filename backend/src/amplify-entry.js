// Amplify's Node.js compute entrypoint, separate from the existing Vercel deployment.
process.env.VERCEL = '1'; // Reuse runtime-only environment handling; do not read dotenv files.
const app = require('./app');
const { createPreviewAttachments } = require('./routes/amplifyPreviewAttachments');

app.use('/api/preview/attachments', createPreviewAttachments());

app.listen(Number(process.env.PORT || 3001), process.env.HOST || '127.0.0.1');
