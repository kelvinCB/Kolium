import { createClient } from '@aws-amplifygen3/backend-client-js';
import { existingAccountGuidance, isKoliumSocialProvider, koliumSocialAuthorizationUrl, type KoliumSocialProvider } from './socialSignIn';
import { guardedFileDownload } from './guardedFileDownload';
import { createPreviewProfile } from './profile';
import { createAmplifyStatistics } from './statistics';
import { createPreviewTimer } from './timer';
import { createAmplifyTaskStore } from './tasks';
import { createAmplifyFeatureRequests } from './featureRequests';
import { taskDetailsColumns, type TaskFormDetails } from './taskFormDetails';

export type AiMode = 'description' | 'rewrite' | 'image';
export type AiResult = { kind: 'text'; suggestion: string } | { kind: 'image'; blob: Blob };
export interface PreviewUser { id: string; email?: string }
export interface MultiAttachment { id: string; filename: string; bytes: number }
export interface PreviewTask { id: number; title: string; status: string }

export function createPreviewApi(url: string, key: string) {
    if (!url || !key) throw new Error('The Amplify preview is missing its backend configuration.');
    const backend = createClient(url, key, { auth: { sessionStore: 'sessionStorage' } });

    async function requireCurrentOwner(expectedUserId: string): Promise<void> {
        const { data, error } = await backend.auth.getSession();
        if (!expectedUserId || error || data.session?.user.id !== expectedUserId) {
            throw new Error('Tu sesión cambió. Vuelve a entrar con tu contraseña para vincular la cuenta.');
        }
    }

    const taskStore = createAmplifyTaskStore(backend);
    const agentTokens = import.meta.env.KOLIUM_AMPLIFY_MCP ? {
        async list() {
            const {data,error}=await backend.from('personal_access_tokens')
                .select('id,name,token_prefix,created_at,last_used_at,expires_at,revoked_at').order('created_at',{ascending:false});
            if(error)throw new Error('No se pudieron cargar los agentes conectados.');
            return (data??[]).map((row:any)=>({id:String(row.id),name:String(row.name),token_prefix:String(row.token_prefix),
                created_at:String(row.created_at),last_used_at:row.last_used_at?String(row.last_used_at):null,
                expires_at:String(row.expires_at),revoked_at:row.revoked_at?String(row.revoked_at):null}));
        },
        async create(name:string) {
            const normalized=name.trim();
            if(!normalized||normalized.length>60)throw new Error('El nombre del agente debe tener entre 1 y 60 caracteres.');
            const {data:sessionData,error:sessionError}=await backend.auth.getSession();
            const session=sessionData.session;
            if(sessionError||!session?.user?.id)throw new Error('Inicia sesión de nuevo para crear un token.');
            const bytes=crypto.getRandomValues(new Uint8Array(32));
            const binary=Array.from(bytes,value=>String.fromCharCode(value)).join('');
            const token='kolium_pilot_'+btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
            const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
            const fingerprint=Array.from(new Uint8Array(digest),value=>value.toString(16).padStart(2,'0')).join('');
            const expiresAt=new Date(Date.now()+60*60*1000).toISOString();
            const {error}=await backend.from('personal_access_tokens').insert({user_id:session.user.id,name:normalized,
                token_prefix:token.slice(0,24),token_hash:fingerprint,expires_at:expiresAt});
            if(error)throw new Error('No se pudo crear el token. Intenta de nuevo.');
            return {token};
        },
        async revoke(id:string) {
            if(!/^[0-9a-f-]{36}$/i.test(id))throw new Error('Token inválido.');
            const {error}=await backend.from('personal_access_tokens').update({revoked_at:new Date().toISOString()})
                .eq('id',id).is('revoked_at',null);
            if(error)throw new Error('No se pudo revocar el token.');
        },
    } : undefined;
    const recovery = {
        async request(email: string, redirectTo: string, locale?: 'es' | 'en') {
            const localizedAuth = locale === 'es' || locale === 'en'
                ? createClient(url, key, { auth: { locale, sessionStore: 'memory' } }).auth
                : backend.auth;
            let { error } = await localizedAuth.requestPasswordReset({ email, redirectTo });
            // An unsupported locale is rejected before email delivery; only this error can be retried.
            if (localizedAuth !== backend.auth && error?.code === 'UNSUPPORTED_LOCALE') {
                ({ error } = await backend.auth.requestPasswordReset({ email, redirectTo }));
            }
            if (error) throw new Error('No se pudo solicitar el enlace. Intenta de nuevo en un momento.');
        },
        async reset(token: string, newPassword: string) {
            const { error } = await backend.auth.resetPassword({ token, newPassword });
            if (error) throw new Error('No se pudo guardar la contraseña. Si el enlace venció, solicita otro.');
        }
    };


    async function requestAttachment(id: number | string, options: RequestInit = {}, part = '', expectedOwner?: string) {
        if ((typeof id === 'number' && !Number.isSafeInteger(id)) || !/^[1-9][0-9]{0,17}$/.test(String(id))) throw new Error('Tarea inválida.');
        const { data } = await backend.auth.getSession();
        if (!data.session?.access_token) throw new Error('Inicia sesión para usar adjuntos.');
        if (expectedOwner && data.session.user.id !== expectedOwner) throw new Error('La sesión cambió.');
        return fetch('/api/preview/attachments/' + id + part, {
            ...options,
            cache: 'no-store',
            redirect: 'error',
            headers: { ...options.headers, 'X-Kolium-Session': data.session.access_token },
        });
    }

    function awsFileUrl(raw: string) {
        const url = new URL(raw);
        if (url.protocol !== 'https:' || url.port || url.username || url.password ||
            !/^(?:[a-z0-9.-]+\.)?s3(?:[.-]us-east-2)?\.amazonaws\.com$/.test(url.hostname)) {
            throw new Error('S3 devolvió una dirección inválida.');
        }
        return url.href;
    }

    function jsonPost(value: unknown): RequestInit {
        return {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(value)};
    }

    return {
        recovery,
        agentTokens,
        async listTrash(): Promise<Array<{id:string;title:string}>> {
            const {data,error}=await backend.rpc('kolium_fixture_trash_entries',{});
            if(error)throw new Error('No se pudo cargar la papelera.');
            return Array.isArray(data)?data.map(row=>({id:String(row.id),title:String(row.title)})):[];
        },
        async setTrash(id: string, restore: boolean): Promise<void> {
            if(!/^[1-9][0-9]{0,17}$/.test(id)) throw new Error('Tarea inválida.');
            const {data,error}=await backend.rpc('kolium_fixture_task_trash',{p_task:id,p_restore:restore});
            if(error || typeof data!=='number' || data<1)throw new Error('No se pudo completar. Revisa si hay un temporizador activo o una tarea padre en papelera.');
        },
        async askAi(id: string, mode: AiMode, input: string, signal?: AbortSignal, draftOwner?: string): Promise<AiResult> {
            const draft = id === 'draft';
            if (!(draft && import.meta.env.KOLIUM_AMPLIFY_DRAFT_AI && draftOwner) && !/^[1-9][0-9]{0,17}$/.test(id)) throw new Error('Tarea inválida.');
            const {data} = await backend.auth.getSession();
            if (!data.session?.access_token) throw new Error('Inicia sesión de nuevo para usar IA.');
            if (draft && (signal?.aborted || data.session.user.id !== draftOwner)) throw new Error('La sesión cambió.');
            async function checkDraftOwner() {
                if (!draft) return;
                const current = await backend.auth.getSession();
                if (signal?.aborted || current.error || current.data.session?.user.id !== draftOwner)
                    throw new Error('La sesión cambió.');
            }
            const response = await fetch('/api/preview/ai/' + id + '/' + mode, {
                ...jsonPost({input}), cache:'no-store', redirect:'error', signal,
                headers:{'Content-Type':'application/json','X-Kolium-Session':data.session.access_token},
            });
            if (!response.ok) {
                if (response.status === 429) throw new Error('Se alcanzó el límite de IA. Intenta más tarde.');
                if (response.status === 401) throw new Error('Inicia sesión de nuevo para usar IA.');
                if (response.status === 422) throw new Error('No se generó un resultado. Prueba con otro texto.');
                throw new Error('No se pudo completar la solicitud de IA.');
            }
            if (mode === 'image') {
                const blob = await response.blob();
                if (blob.type !== 'image/png' || !blob.size || blob.size > 6291456) throw new Error('La imagen no es válida.');
                await checkDraftOwner();
                return {kind:'image',blob};
            }
            const result: {suggestion?: unknown} = await response.json();
            if (typeof result.suggestion !== 'string' || !result.suggestion.trim() || result.suggestion.length > 20000) {
                throw new Error('La sugerencia no es válida.');
            }
            await checkDraftOwner();
            return {kind:'text',suggestion:result.suggestion};
        },
        profile: createPreviewProfile(backend),
        async listFiles(id: string): Promise<MultiAttachment[]> {
            const response = await requestAttachment(id,{},'/files');
            if (!response.ok) throw new Error('No se pudieron listar los archivos.');
            return response.json();
        },
        async uploadFile(id: string, file: File, expectedOwner?: string): Promise<MultiAttachment> {
            if (!file.size || file.size > 10485760) throw new Error('El archivo debe pesar entre 1 byte y 10 MiB.');
            const requested = await requestAttachment(id,jsonPost({filename:file.name, bytes:file.size}),'/files/request',expectedOwner);
            if (!requested.ok) throw new Error('No se pudo preparar la subida.');
            const plan = await requested.json();
            if (import.meta.env.KOLIUM_AMPLIFY_GUARDED_FILES &&
                (typeof plan.epoch !== 'string' || !/^(0|[1-9][0-9]{0,17})$/.test(plan.epoch))) {
                throw new Error('El permiso de subida no es válido.');
            }
            const body = new FormData();
            for (const [name,value] of Object.entries(plan.fields)) {
                if (typeof value !== 'string') throw new Error('La subida no se pudo preparar.');
                body.append(name,value);
            }
            body.append('file',file);
            if (expectedOwner && (await backend.auth.getSession()).data.session?.user.id !== expectedOwner) {
                throw new Error('La sesión cambió.');
            }
            const sent = await fetch(awsFileUrl(plan.url),{method:'POST', body, credentials:'omit', redirect:'error'});
            if (!sent.ok) throw new Error('S3 no recibió el archivo.');
            const confirmed = await requestAttachment(id,jsonPost({id:plan.id,bytes:file.size,
                ...(import.meta.env.KOLIUM_AMPLIFY_GUARDED_FILES ? {epoch:plan.epoch} : {})}),'/files/confirm',expectedOwner);
            if (!confirmed.ok) throw new Error('S3 recibió el archivo, pero no se pudo confirmar.');
            return confirmed.json();
        },
        async fileDownloadUrl(id: string, file: string): Promise<string> {
            if (import.meta.env.KOLIUM_AMPLIFY_GUARDED_FILES) {
                const blob=await guardedFileDownload((offset,etag)=>requestAttachment(id,jsonPost({id:file,offset,etag}),'/files/read'));
                return URL.createObjectURL(blob);
            }
            const response = await requestAttachment(id,jsonPost({id:file}),'/files/download');
            if (!response.ok) throw new Error('No se pudo preparar la descarga.');
            return awsFileUrl((await response.json()).url);
        },
        featureRequests: createAmplifyFeatureRequests(backend),
        taskTimer: createPreviewTimer(backend),
        timeStatistics: createAmplifyStatistics(backend),
        listBoardTasks: taskStore.list,
        listBoardTimers: taskStore.timerSummary,
        exportBoardCsv: taskStore.exportCsv,
        importBoardCsv: import.meta.env.KOLIUM_AMPLIFY_CSV_IMPORT ? taskStore.importCsv : undefined,
        editBoardTask: taskStore.edit,
        moveBoardTask: taskStore.move,
        addBoardSubtask: taskStore.addChild,
        listBoardComments: taskStore.listComments,
        addBoardComment: taskStore.addComment,
        async getUser(): Promise<PreviewUser | null> {
            const { data, error } = await backend.auth.getSession();
            if (error) throw new Error('Could not verify your session.');
            return data.session?.user ?? null;
        },
        async signIn(email: string, password: string): Promise<PreviewUser> {
            const { data, error } = await backend.auth.signIn.email({ email, password });
            if (error || !data?.session?.user) throw new Error('Could not sign in. Check your preview account details.');
            return data.session.user;
        },
        async register(email: string, password: string): Promise<{ user: PreviewUser; signedIn: boolean }> {
            const { data, error } = await backend.auth.signUp.email({ email: email.trim().toLowerCase(), password });
            if (error || !data?.user) {
                if (error?.code === 'PASSWORD_TOO_SHORT') throw new Error('La contraseña debe tener al menos 12 caracteres.');
                if (error?.code === 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL') throw new Error('Ya existe una cuenta con ese correo. Inicia sesión o recupera la contraseña.');
                if (error?.code === 'EMAIL_PASSWORD_SIGN_UP_DISABLED') throw new Error('El registro con correo y contraseña aún no está habilitado en este entorno.');
                throw new Error('No se pudo crear la cuenta. Revisa los datos e inténtalo de nuevo.');
            }
            return { user: data.user, signedIn: Boolean(data.session) };
        },
        async beginSocialSignIn(provider: KoliumSocialProvider): Promise<string> {
            if (!isKoliumSocialProvider(provider)) throw new Error('Proveedor de acceso no permitido.');
            const callbackURL = new URL('/auth/callback', window.location.origin).href;
            const { data, error } = await backend.auth.signIn.social({ provider, callbackURL });
            if (error || !data?.url) throw new Error(existingAccountGuidance(error?.code)
                || 'No se pudo iniciar el acceso. Puedes entrar con tu correo.');
            return koliumSocialAuthorizationUrl(provider, data.url);
        },
        async listLinkedProviders(expectedUserId: string): Promise<KoliumSocialProvider[]> {
            await requireCurrentOwner(expectedUserId);
            const { data, error } = await backend.auth.listAccounts();
            if (error || !Array.isArray(data?.accounts)) throw new Error('No se pudieron consultar las cuentas vinculadas.');
            await requireCurrentOwner(expectedUserId);
            return [...new Set(data.accounts.map(account => account.providerId).filter(isKoliumSocialProvider))];
        },
        async beginSocialLink(provider: KoliumSocialProvider, expectedUserId: string): Promise<string> {
            if (!isKoliumSocialProvider(provider)) throw new Error('Proveedor de acceso no permitido.');
            await requireCurrentOwner(expectedUserId);
            const callbackURL = new URL('/?profile=connections', window.location.origin).href;
            const { data, error } = await backend.auth.linkAccount({ provider, callbackURL });
            if (error || !data?.url) throw new Error('No se pudo iniciar la vinculación. Usa una cuenta del proveedor con el mismo correo.');
            const target = koliumSocialAuthorizationUrl(provider, data.url);
            await requireCurrentOwner(expectedUserId);
            return target;
        },
        async signOut(): Promise<void> {
            const { error } = await backend.auth.signOut();
            if (error) throw new Error('Could not sign out. Try again.');
        },
        async attachmentInfo(id: string): Promise<{ filename: string; bytes: number } | null> {
            const response = await requestAttachment(id, {method: 'HEAD'});
            if (response.status === 404) return null;
            if (!response.ok) throw new Error('No se pudo consultar el adjunto.');
            const filename = response.headers.get('X-Kolium-Filename');
            const size = response.headers.get('X-Kolium-Size');
            const bytes = size === null ? NaN : Number(size);
            if (!filename || !Number.isSafeInteger(bytes) || bytes <= 0 || bytes > 4 * 1024 * 1024) {
                throw new Error('El adjunto no devolvió datos válidos.');
            }
            return {filename, bytes};
        },
        async attach(id: number | string, file: File): Promise<void> {
            if (!file.size || file.size > 4 * 1024 * 1024) throw new Error('Elige un archivo de hasta 4 MiB.');
            const response = await requestAttachment(id, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/octet-stream', 'X-Kolium-Filename': file.name.replace(/[^A-Za-z0-9._-]/g, '_').slice(-120) },
                body: file,
            });
            if (!response.ok) throw new Error('No se pudo guardar el adjunto.');
        },
        async download(id: number | string): Promise<{ blob: Blob; filename: string }> {
            const response = await requestAttachment(id);
            if (!response.ok) throw new Error(response.status === 404 ? 'No hay adjunto para esta tarea.' : 'No se pudo descargar el adjunto.');
            const filename = response.headers.get('Content-Disposition')?.match(/filename="([A-Za-z0-9._-]+)"/)?.[1] ?? 'attachment';
            return { blob: await response.blob(), filename };
        },
        async list(): Promise<PreviewTask[]> {
            const { data, error } = await backend.from('tasks').select('id,title,status').order('id', { ascending: false });
            if (error) throw new Error('Could not load tasks.');
            return (data ?? []) as PreviewTask[];
        },
        async add(title: string, user: PreviewUser, details?: TaskFormDetails, content?: {description:string;status:string}): Promise<string> {
            const trimmed = title.trim();
            if (!trimmed || trimmed.length > 160) throw new Error('Enter a title of 1 to 160 characters.');
            if(content && (content.description.length > 20000 || !['Open','In Progress','Review','Done'].includes(content.status))) throw new Error('Revisa la descripción y el estado de la tarea.');
            const { data, error } = await backend.from('tasks').insert({ title: trimmed, user_id: user.id, ...(content??{}), ...(details ? taskDetailsColumns(details) : {}) }).select('id').single();
            if (error || !data?.id) throw new Error('Could not save the task.');
            return String(data.id);
        }
    };
}
