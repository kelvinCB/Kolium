// Initial protected production candidate: no Supabase, S3, legacy routes or dotenv.
const express = require('express');
const app = express();
app.disable('x-powered-by');
app.get('/api/health', (_req, res) => {
    const configured = Boolean(process.env.AMPLIFY_BACKEND_URL && process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY);
    res.set('Cache-Control','no-store').status(configured ? 200 : 503)
        .json({status:configured?'healthy':'missing_configuration',mode:'private-production-candidate',storage:'disabled'});
});
app.listen(Number(process.env.PORT || 3001), process.env.HOST || '127.0.0.1');
