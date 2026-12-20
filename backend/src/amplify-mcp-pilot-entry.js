const express = require('express');
const { createAmplifyMcp } = require('./routes/amplifyMcp');

const app = express();
app.disable('x-powered-by');
app.get('/api/health', (_req, res) => res.set('Cache-Control','no-store').json({status:'healthy', mode:'mcp-pilot'}));
app.use('/api/mcp', createAmplifyMcp());
app.listen(Number(process.env.PORT || 3001), process.env.HOST || '127.0.0.1');
