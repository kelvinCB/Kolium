const express = require('express');
const { createHash } = require('node:crypto');
const { createClient } = require('@aws-amplifygen3/backend-client-js');
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { z } = require('zod');

const tokenPattern = /^kolium_pilot_[A-Za-z0-9_-]{43}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const blocked = () => new Error('Pilot request unavailable');

function createAmplifyMcp(env = process.env, { makeBackend = createClient, now = Date.now } = {}) {
    const router = express.Router();
    router.disable?.('x-powered-by');
    router.use((_req, res, next) => {
        res.set({ 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer' });
        next();
    });
    router.post('/', express.json({ limit:'32kb', inflate:false, strict:true }), async (req, res) => {
        const origin = env.KOLIUM_MCP_ORIGIN;
        const isolatedBranch = env.AMPLIFY_ENVIRONMENT_NAME === 'preview' &&
            /:app\/kolium-migration-preview\/environment\/preview\/branch\/source-upload$/.test(env.AMPLIFY_BACKEND_BRANCH_ARN ?? '');
        if (!isolatedBranch || env.KOLIUM_MCP_ENABLED !== '1' || !origin || !/^https:\/\//.test(origin)) return res.sendStatus(404);
        if (req.path !== '/' || (req.get('origin') && req.get('origin') !== origin) || req.get('cookie')) return res.sendStatus(400);
        if (!req.is('application/json')) return res.sendStatus(415);
        const authorization = req.get('authorization') ?? '';
        const token = /^Bearer (kolium_pilot_[A-Za-z0-9_-]{43})$/.exec(authorization)?.[1];
        if (!token || !tokenPattern.test(token)) return res.status(401).set('WWW-Authenticate','Bearer').end();
        const { AMPLIFY_BACKEND_URL:url, AMPLIFY_BACKEND_PUBLISHABLE_KEY:key } = env;
        if (!url || !key) return res.sendStatus(503);
        const fingerprint = createHash('sha256').update(token).digest('hex');

        const headers = new Headers();
        headers.set('x-kolium-mcp-fingerprint', fingerprint);
        const safeClient = () => makeBackend(url, key, { global: { fetch: (destination, init = {}) => {
            const target = new URL(destination);
            if (target.origin !== new URL(url).origin || !target.pathname.startsWith('/rest/v1/') || !['GET','POST'].includes(init.method ?? 'GET')) throw blocked();
            const next = new Headers(init.headers);
            next.set('x-kolium-mcp-fingerprint', fingerprint);
            if (res.locals.requestKey) next.set('x-kolium-mcp-request-key', res.locals.requestKey);
            return fetch(target, { ...init, headers:next, redirect:'error', credentials:'omit', cache:'no-store' });
        } } });

        async function createTask(title, requestId) {
            if (env.KOLIUM_MCP_ENABLED !== '1') throw blocked();
            try {
                const client = safeClient();
                const capability = await client.from('personal_access_tokens').select('id,user_id')
                    .eq('token_hash', fingerprint).is('revoked_at', null).gt('expires_at', new Date(now()).toISOString()).limit(1).maybeSingle();
                if (capability.status === 401 || capability.status === 403 || !capability.data?.id || !capability.data?.user_id) throw blocked();
                if (capability.error) throw blocked();
                const requestKey = createHash('sha256').update(`${capability.data.id}\0${requestId}`).digest('hex');
                res.locals.requestKey = requestKey;
                const receipt = await client.from('tasks').select('id,mcp_request_title').eq('mcp_request_key', requestKey).limit(1).maybeSingle();
                if (receipt.error) throw blocked();
                if (receipt.data) {
                    if (receipt.data.mcp_request_title !== title) throw blocked();
                    return String(receipt.data.id);
                }
                const inserted = await client.from('tasks').insert({ user_id:capability.data.user_id, title, status:'Open',
                    mcp_request_key:requestKey, mcp_request_title:title }).select('id,mcp_request_title').single();
                if (!inserted.error && inserted.data?.mcp_request_title === title) return String(inserted.data.id);
                // A repeated request or a lost response is resolved by the database receipt.
                const after = await client.from('tasks').select('id,mcp_request_title').eq('mcp_request_key', requestKey).limit(1).maybeSingle();
                if (after.error || after.data?.mcp_request_title !== title) throw blocked();
                return String(after.data.id);
            } catch { throw blocked(); }
        }

        const server = new McpServer({ name:'Kolium', version:'0.1.0' });
        server.registerTool('create_task', {
            description:'Crea una tarea abierta en la cuenta Kolium que emitió este token. Usa el mismo request_id al repetir una solicitud.',
            inputSchema:z.object({ title:z.string().trim().min(1).max(200), request_id:z.string().regex(uuidPattern) }).strict(),
            outputSchema:z.object({ taskId:z.string().regex(/^[1-9][0-9]*$/) }).strict(),
        }, async ({ title, request_id }) => {
            try {
                const taskId = await createTask(title, request_id);
                const result = { taskId };
                return { content:[{ type:'text', text:JSON.stringify(result) }], structuredContent:result };
            } catch {
                return { isError:true, content:[{ type:'text', text:'No se pudo confirmar la tarea. Reintenta con el mismo request_id.' }] };
            }
        });
        const transport = new StreamableHTTPServerTransport({ sessionIdGenerator:undefined, enableJsonResponse:true });
        try {
            await server.connect(transport);
            await transport.handleRequest(req, res, req.body);
        } catch {
            if (!res.headersSent) res.sendStatus(503);
        } finally {
            await server.close().catch(() => {});
        }
    });
    router.all('/', (_req, res) => res.status(405).set('Allow','POST').end());
    router.use((_req, res) => res.sendStatus(404));
    router.use((error, _req, res, next) => {
        if (res.headersSent) return next(error);
        return res.sendStatus(error?.type === 'entity.too.large' ? 413 : error?.type === 'encoding.unsupported' ? 415 : 400);
    });
    return router;
}

module.exports = { createAmplifyMcp };
