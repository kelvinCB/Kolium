const express = require('express');
const { createClient } = require('@aws-amplifygen3/backend-client-js');

const modes = Object.freeze({
    description: { max: 160, instructions: 'Redacta una descripción breve y útil para una tarea a partir de su título. Conserva el idioma de la entrada. Devuelve solo la descripción, en texto plano.' },
    rewrite: { max: 5000, instructions: 'Corrige gramática y claridad sin cambiar el significado ni el idioma. Devuelve solo el texto corregido.' },
    image: { max: 800 }
});
const pngSignature = Buffer.from([137,80,78,71,13,10,26,10]);
function createAmplifyAi(env = process.env, { makeBackend = createClient, request = fetch, now = Date.now, reserveDraftBudget } = {}) {
    const router = express.Router();
    const owners = new Map();
    const active = new Set();
    let day, totals;
    router.use((_req, res, next) => {
        res.set({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
        next();
    });
    router.post('/:task/:mode', express.json({limit:'24kb',inflate:false}), async (req, res) => {
        const { AMPLIFY_BACKEND_URL:url, AMPLIFY_BACKEND_PUBLISHABLE_KEY:key, OPENAI_API_KEY:secret } = env;
        if (env.KOLIUM_ENABLE_AI !== '1' || !url || !key || !secret) return res.sendStatus(503);
        const token = req.get('X-Kolium-Session');
        if (!token || token.length > 4096 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return res.sendStatus(401);
        const {task, mode} = req.params;
        const policy = Object.hasOwn(modes,mode) ? modes[mode] : null;
        const draft = task === 'draft';
        if (!policy || (!draft && !/^[1-9][0-9]{0,17}$/.test(task))) return res.sendStatus(404);
        // An isolated candidate cannot accidentally turn draft requests on.
        if (draft && (env.KOLIUM_ENABLE_DRAFT_AI !== '1' || typeof reserveDraftBudget !== 'function'))
            return res.sendStatus(404);
        const input = typeof req.body?.input === 'string' ? req.body.input.trim() : '';
        if (!input || input.length > policy.max || Object.keys(req.body).length !== 1) return res.sendStatus(400);
        let owner;
        try {
            const backend = makeBackend(url,key,{webTokenProvider:()=>token});
            // The profile read is authenticated and owner-scoped by RLS. No client-supplied
            // owner ID, JWT claim decoding, hidden task, or identity based on email.
            const result = draft
                ? await backend.from('profiles').select('id').maybeSingle()
                : await backend.from('tasks').select('user_id').eq('id',task).maybeSingle();
            if (result.status === 401 || result.status === 403) return res.sendStatus(401);
            if (result.error) return res.sendStatus(503);
            owner = draft ? result.data?.id : result.data?.user_id;
            if (typeof owner !== 'string' || !/^[\w-]{1,128}$/.test(owner)) return res.sendStatus(404);
        } catch { return res.sendStatus(503); }

        const bucket = mode === 'image' ? 'image' : 'text';
        const today = Math.floor(now()/86400000);
        if (day !== today) { day=today; owners.clear(); totals={text:0,image:0}; }
        const ownerCount = owners.get(owner) ?? {text:0,image:0};
        if (active.size >= 3 || active.has(owner) || totals[bucket] >= (bucket === 'image' ? 5 : 30)
            || ownerCount[bucket] >= (bucket === 'image' ? 2 : 10)) return res.sendStatus(429);
        active.add(owner);
        totals[bucket]++; ownerCount[bucket]++; owners.set(owner,ownerCount);
        try {
            // Reservations are spent before a request that can incur cost, even if its
            // response is lost. Fail closed if the durable budget cannot be reserved.
            if (draft) {
                let decision;
                try { decision = await reserveDraftBudget({owner,bucket,today}); }
                catch { return res.sendStatus(503); }
                if (decision === 'limit') return res.sendStatus(429);
                if (decision !== 'reserved') return res.sendStatus(503);
            }
            const image = mode === 'image';
            const body = image ? {model:'gpt-image-2.6-flare',prompt:input,quality:'low',size:'1024x1024',n:1}
                : {model:'gpt-6-luna',instructions:policy.instructions,input, reasoning:{effort:'medium'},service_tier:'fast',
                    max_output_tokens:mode === 'rewrite' ? 2300 : 450, store:false};
            const upstream = await request('https://api.openai.com/v1/' + (image ? 'images/generations' : 'responses'), {
                method:'POST',redirect:'error',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},
                body:JSON.stringify(body),signal:AbortSignal.timeout(55000)
            });
            if (!upstream.ok) {
                if (upstream.status === 429) return res.status(429).json({error:'quota_or_rate'});
                if (upstream.status === 400) return res.status(422).json({error:'request_rejected'});
                return res.sendStatus(502);
            }
            const result = await upstream.json();
            if (image) {
                const base64 = result.data?.[0]?.b64_json;
                if (typeof base64 !== 'string' || base64.length > 8 * 1024 * 1024) return res.sendStatus(502);
                const bytes = Buffer.from(base64,'base64');
                if (bytes.length < 33 || !bytes.subarray(0,8).equals(pngSignature)) return res.sendStatus(502);
                return res.set({'Content-Type':'image/png','Content-Security-Policy':"default-src 'none'; sandbox"}).send(bytes);
            }
            if (result.status !== 'completed') return res.sendStatus(502);
            const suggestion = (result.output ?? []).flatMap(item => item.type === 'message' ? (item.content ?? []) : [])
                .filter(item => item.type === 'output_text' && typeof item.text === 'string')
                .map(item => item.text).join('\n').trim();
            if (!suggestion || suggestion.length > 20000) return res.sendStatus(422);
            return res.json({suggestion});
        } catch { return res.sendStatus(502); }
        finally { active.delete(owner); }
    });
    router.use((err, _req, res, _next) => {
        res.sendStatus(err?.type === 'entity.too.large' ? 413 : err?.type === 'encoding.unsupported' ? 415 : 400);
    });
    return router;
}

module.exports = { createAmplifyAi };
