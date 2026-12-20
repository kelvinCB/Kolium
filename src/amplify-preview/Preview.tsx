import { DraftTaskAi } from './DraftTaskAi';
import { useEffect, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { HelpCircle } from 'lucide-react';
import { ThemeProvider, useTheme } from '../contexts/ThemeContext';
import { BoardLoading } from './ParityBoard';
import { DashboardDialog } from './DashboardDialog';
import { TaskCsvExportDialog } from './TaskCsvExportDialog';
import { TaskCsvImportDialog } from './TaskCsvImportDialog';
import { downloadTasksCsv } from './taskCsv';
import { DashboardAccountMenu } from './DashboardAccountMenu';
import { useDashboardProfile } from './useDashboardProfile';
import { ProfileEditor } from './ProfileEditor';
import { ProductionLogin } from './ProductionLogin';
import { FeatureRequestsPanel } from './FeatureRequestsPanel';
import { useTranslation } from 'react-i18next';
import { DashboardTaskActions, DashboardTaskFields, DashboardTaskText } from './DashboardTaskFields';
import { taskFormDetails } from './taskFormDetails';
import type { PreviewTask, PreviewUser, createPreviewApi } from './client';
import { existingAccountGuidance, type KoliumSocialProvider } from './socialSignIn';

type FullPreviewApi = ReturnType<typeof createPreviewApi>;
type OptionalMethods = 'listBoardTimers' | 'exportBoardCsv' | 'importBoardCsv' | 'askAi' | 'listTrash' | 'setTrash' | 'featureRequests' | 'beginSocialSignIn' | 'listLinkedProviders' | 'beginSocialLink' | 'agentTokens';
export type PreviewApi = Omit<FullPreviewApi, 'recovery' | OptionalMethods> & Partial<Pick<FullPreviewApi, OptionalMethods>>;
const socialButtons = [
    ['google', 'Continuar con Google'],
    ['github', 'Continuar con GitHub'],
] as const;
type Props = {
    api: PreviewApi;
    board?: (revision: string, onTitleSaved: (id: string, title: string) => void, controls: {account: ReactNode; renderAccount?: (visibleTaskIds: readonly string[]) => ReactNode; openCreate: () => void}) => ReactNode;
    socialProviders?: readonly KoliumSocialProvider[];
    productionLogin?: boolean;
    accountLinkingEnabled?: boolean;
    openConnections?: boolean;
    landingErrorCode?: string | null;
};
function SessionCheckShell() {
    const { theme } = useTheme();
    return <BoardLoading dark={theme === 'dark'} production statusText="Comprobando la sesión…"/>;
}

export function Preview({ api, board, socialProviders = [], productionLogin, accountLinkingEnabled = false,
    openConnections = false, landingErrorCode }: Props) {
    const { t } = useTranslation();
    const [user, setUser] = useState<PreviewUser | null>(null);
    const [checkingSession, setCheckingSession] = useState(true);
    const showProfile=!import.meta.env.KOLIUM_AMPLIFY_PRIVATE_PRODUCTION || import.meta.env.KOLIUM_AMPLIFY_PROFILE_EDITOR;
    const dashboardProfile=useDashboardProfile(api.profile,board && showProfile ? user?.id : undefined);
    const [tasks, setTasks] = useState<PreviewTask[]>([]);
    const [loading, setLoading] = useState(true);
    const [message, setMessage] = useState(() => existingAccountGuidance(landingErrorCode));
    const [title, setTitle] = useState('');
    const [draftDescription, setDraftDescription] = useState('');
    const [importRevision, setImportRevision] = useState(0);
    const [exportIds, setExportIds] = useState<readonly string[]>([]);
    const [panel, setPanel] = useState<'create'|'profile'|'help'|'import'|'export'|null>(null);
    const [selectedFiles, setSelectedFiles] = useState<Array<{key:string; file:File}>>([]);
    const [draftOwner, setDraftOwner] = useState<string | null>(null);
    const [newTaskId, setNewTaskId] = useState<string | null>(null);
    const attachmentsEnabled = Boolean(board && import.meta.env.KOLIUM_AMPLIFY_MULTI_ATTACHMENTS);
    function closeCreate() {
        setDraftDescription('');
        setSelectedFiles([]);
        setDraftOwner(null);
        setNewTaskId(null);
        setPanel(null);
    }
    async function uploadSelected(id: string) {
        if (!draftOwner || (await api.getUser())?.id !== draftOwner) {
            closeCreate();
            throw new Error('La sesión cambió. Se descartaron los archivos pendientes.');
        }
        const failed: typeof selectedFiles = [];
        for (const item of selectedFiles) {
            try { await api.uploadFile(id, item.file, draftOwner); }
            catch { failed.push(item); }
        }
        if ((await api.getUser())?.id !== draftOwner) {
            closeCreate();
            throw new Error('La sesión cambió. Se descartaron los archivos pendientes.');
        }
        setSelectedFiles(failed);
        if (failed.length) setMessage('La tarea ya está creada. No se pudieron guardar: ' + failed.map(item => item.file.name).join(', ') + '.');
        else closeCreate();
    }
    const signedInId = user?.id;
    useEffect(() => {
        if (!draftOwner) return;
        let active = true;
        const check = () => void api.getUser().then(current => {
            if (active && current?.id !== draftOwner) closeCreate();
        }, () => { if (active) closeCreate(); });
        window.addEventListener('focus', check);
        window.addEventListener('pageshow', check);
        return () => {
            active = false;
            window.removeEventListener('focus', check);
            window.removeEventListener('pageshow', check);
        };
    }, [api, draftOwner]);

    useEffect(() => { if (signedInId && openConnections && accountLinkingEnabled) setPanel('profile'); }, [signedInId, openConnections, accountLinkingEnabled]);
    const connections = useMemo(() => {
        const list = api.listLinkedProviders;
        const start = api.beginSocialLink;
        const id = user?.id;
        if (!accountLinkingEnabled || !socialProviders.length || !id || !list || !start) return undefined;
        return {
            providers: socialProviders,
            list: () => list(id),
            begin: (provider: KoliumSocialProvider) => start(provider, id),
            initialError: openConnections && landingErrorCode === 'unable_to_link_account'
                ? 'No se completó la vinculación. Verifica que el proveedor use el mismo correo.' : '',
        };
    }, [accountLinkingEnabled, api, landingErrorCode, openConnections, socialProviders, user?.id]);

    useEffect(() => {
        let active = true;
        void (async () => {
            try {
                const signedIn = await api.getUser();
                if (!active) return;
                setCheckingSession(false);
                if (signedIn) {
                    setUser(signedIn);
                    const ownedTasks = await api.list();
                    if (active) setTasks(ownedTasks);
                }
            } catch (error) {
                if (active) {
                    setCheckingSession(false);
                    setMessage((error as Error).message);
                }
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => { active = false; };
    }, [api]);

    useEffect(() => {
        if (productionLogin && user) {
            document.title = 'Kolium';
            if (window.location.pathname === '/auth/callback' || window.location.pathname === '/login') {
                window.history.replaceState(null, '', '/');
            }
        }
    }, [productionLogin, user]);

    async function run(operation: () => Promise<void>) {
        setLoading(true);
        setMessage('');
        try { await operation(); }
        catch (error) { setMessage((error as Error).message); }
        finally { setLoading(false); }
    }

    function login(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        void run(async () => {
            const signedIn = await api.signIn(String(form.get('email')), String(form.get('password')));
            setUser(signedIn);
            setTasks(await api.list());
        });
    }

    function startSocialSignIn(provider: KoliumSocialProvider) {
        const begin = api.beginSocialSignIn;
        if (!begin || loading || !socialProviders.includes(provider)) return;
        void run(async () => window.location.assign(await begin(provider)));
    }

    function add(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!user || loading || newTaskId) return;
        const form = event.currentTarget;
        const details = board ? taskFormDetails(form) : undefined;
        void run(async () => {
            if (details) {
                if ((selectedFiles.length || import.meta.env.KOLIUM_AMPLIFY_DRAFT_AI) && (!draftOwner || (await api.getUser())?.id !== draftOwner)) {
                    closeCreate();
                    throw new Error('La sesión cambió. Se descartaron los archivos pendientes.');
                }
                const data=new FormData(form);
                const id = await api.add(title, user, details, {description:String(data.get('description')??''),status:String(data.get('status')??'Open')});
                if (selectedFiles.length) {
                    setNewTaskId(id);
                    setTasks(current => [...current, {id: Number(id), title: title.trim(), status: String(data.get("status") ?? "Open")}]);
                    return;
                }
            }
            else await api.add(title, user);
            setTitle('');
            form.reset();
            setTasks(await api.list());
            setPanel(null);
        });
    }

    if (productionLogin && checkingSession && !user) return <ThemeProvider><SessionCheckShell/></ThemeProvider>;

    if (!user && productionLogin) return <ProductionLogin login={login} startSocial={startSocialSignIn}
        socialProviders={api.beginSocialSignIn ? socialProviders : []}
        accountLinkingEnabled={accountLinkingEnabled} loading={loading} message={message} />;

    if (user && board) {
        const openCreate=()=>{setTitle('');setDraftDescription('');setMessage('');setSelectedFiles([]);setNewTaskId(null);setDraftOwner(user.id);setPanel('create');};
        const signOut=()=>void run(async()=>{closeCreate();await api.signOut();setTasks([]);setTitle('');setUser(null);});
        const renderAccount = (visibleTaskIds?: readonly string[]) => <DashboardAccountMenu email={user.email} busy={loading} identity={dashboardProfile.profile} avatar={dashboardProfile.url}
            profile={showProfile?()=>setPanel('profile'):undefined}
            help={api.featureRequests?()=>setPanel('help'):undefined}
            importTasks={api.importBoardCsv ? () => setPanel('import') : undefined}
            exportTasks={api.exportBoardCsv && visibleTaskIds ? () => {
                setExportIds(visibleTaskIds);
                setPanel('export');
            } : undefined} signOut={signOut}/>;
        return <ThemeProvider>
            {board(user.id + ':' + importRevision + ':' + tasks.map(task => task.id).join(','), (id, nextTitle) =>
                setTasks(current=>current.map(task=>String(task.id)===id?{...task,title:nextTitle}:task)), {
                    account:renderAccount(),renderAccount,openCreate,
                })}
            {api.featureRequests && <button id="help-fab" type="button" aria-haspopup="dialog" aria-expanded={panel==='help'}
                aria-label={t('help.fab_label')} title={t('help.fab_label')} onClick={()=>setPanel('help')}
                className="fixed bottom-[max(1.5rem,env(safe-area-inset-bottom))] right-[max(1.5rem,env(safe-area-inset-right))] z-40 flex h-14 w-14 items-center justify-center rounded-full bg-primary-600 text-white shadow-xl transition-colors hover:bg-primary-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary-500">
                <HelpCircle aria-hidden="true" className="h-7 w-7" />
            </button>}
            {message && panel!=='create' && <p role="alert" className={`fixed right-4 z-50 rounded-lg bg-red-800 p-3 text-white ${api.featureRequests?'bottom-24':'bottom-4'}`}>{message}</p>}
            {panel==='create' && <DashboardDialog title={t('tasks.new_task')} taskForm close={()=>{if(!loading)closeCreate();}}>
                {newTaskId ? <section className="space-y-4 p-4 sm:p-6">
                    <p role="status">Tarea creada. Los archivos seleccionados aún no se han subido.</p>
                    <ul>{selectedFiles.map(({file,key})=><li key={key}>{file.name} <button type="button" disabled={loading} aria-label={'Quitar '+file.name}
                        onClick={()=>setSelectedFiles(current=>current.filter(item=>item.key!==key))}>Quitar</button></li>)}</ul>
                    {message && <p role="alert">{message}</p>}
                    <button type="button" disabled={loading || !selectedFiles.length} className="rounded bg-indigo-700 px-3 py-2 text-white" onClick={()=>void run(()=>uploadSelected(newTaskId))}>Guardar adjuntos</button>{' '}
                    <button type="button" disabled={loading} onClick={closeCreate}>Cerrar sin subir los pendientes</button>
                </section> : <form onSubmit={add} data-testid="task-form-modal">
                    <div className="space-y-6 p-4 sm:p-6">
                        <DashboardTaskText title={title} onTitle={setTitle} description={draftDescription} onDescription={setDraftDescription}/>
                        <DashboardTaskFields disabled={loading} editStatus/>
                        {attachmentsEnabled && <fieldset disabled={loading} className="space-y-2">
                            <label className="block">Seleccionar archivos adjuntos
                                <input type="file" multiple className="block w-full min-w-0 max-w-full" onChange={event=>{
                                    const files = Array.from(event.currentTarget.files ?? []);
                                    const accepted = files.filter(file => file.size > 0 && file.size <= 10485760).slice(0, 10);
                                    event.currentTarget.value = '';
                                    setSelectedFiles(accepted.map(file=>({key:crypto.randomUUID(),file})));
                                    setMessage(accepted.length === files.length ? '' : 'Elige hasta 10 archivos de 1 byte a 10 MiB cada uno.');
                                }}/>
                            </label>
                            <p>Se suben solo cuando guardes los adjuntos después de crear la tarea.</p>
                            {selectedFiles.length > 0 && <><ul>{selectedFiles.map(({file,key})=><li key={key}>{file.name} <button type="button" disabled={loading} aria-label={'Quitar '+file.name}
                        onClick={()=>setSelectedFiles(current=>current.filter(item=>item.key!==key))}>Quitar</button></li>)}</ul>
                                <button type="button" onClick={()=>setSelectedFiles([])}>Quitar selección</button></>}
                        </fieldset>}
                        {import.meta.env.KOLIUM_AMPLIFY_AI && api.askAi && (
                            import.meta.env.KOLIUM_AMPLIFY_DRAFT_AI && draftOwner === user.id
                                ? <fieldset key={draftOwner} disabled={loading}>
                                    <DraftTaskAi owner={draftOwner} title={title} description={draftDescription}
                                        ask={api.askAi} apply={setDraftDescription}
                                        queue={attachmentsEnabled ? async file=>{
                                            if (selectedFiles.length >= 10) throw new Error('No se pudo preparar la imagen.');
                                            const pending={key:crypto.randomUUID(),file};
                                            setSelectedFiles(current=>current.length<10 ? [...current,pending] : current);
                                        } : undefined} />
                                  </fieldset>
                                : <p>El asistente de IA estará disponible al abrir la tarea una vez creada.</p>
                        )}
                        {message && <p role="alert">{message}</p>}
                    </div>
                    <DashboardTaskActions disabled={loading} close={closeCreate}/>
                </form>}
            </DashboardDialog>}
            {panel==='profile' && <DashboardDialog title={t('account.my_profile')} profileForm close={()=>setPanel(null)}><ProfileEditor api={api.profile} state={dashboardProfile} email={user.email} close={()=>setPanel(null)} connections={connections} agents={api.agentTokens} initialTab={openConnections && accountLinkingEnabled ? 'connections' : 'profile'} /></DashboardDialog>}
            {panel==='export' && api.exportBoardCsv && <TaskCsvExportDialog close={()=>setPanel(null)}
                submit={async mode=>{
                    const csv = await api.exportBoardCsv!(user.id,mode==='complete'?'complete':exportIds);
                    if ((await api.getUser())?.id !== user.id) throw new Error('La sesión cambió.');
                    downloadTasksCsv(csv);
                }}/>}
            {panel==='import' && api.importBoardCsv && <TaskCsvImportDialog close={()=>setPanel(null)}
                submit={async (importTasks,importKey)=>{
                    const count = await api.importBoardCsv!(user.id,importKey,importTasks);
                    setImportRevision(value=>value+1);
                    return count;
                }}/>}
            {panel==='help' && api.featureRequests && <DashboardDialog title="Ayuda y solicitudes" close={()=>setPanel(null)}><FeatureRequestsPanel api={api.featureRequests} embedded/></DashboardDialog>}
        </ThemeProvider>;
    }

    return <main className={board && user ? "mx-auto max-w-7xl space-y-5 p-6" : "mx-auto max-w-xl space-y-5 p-6"}>
        <h1 className="text-3xl font-bold">{productionLogin ? 'Kolium' : import.meta.env.KOLIUM_AMPLIFY_PRIVATE_PRODUCTION ? 'Kolium · Producción privada' : 'Kolium · Prueba de Amplify'}</h1>
        {!productionLogin && <p>{import.meta.env.KOLIUM_AMPLIFY_PRIVATE_PRODUCTION
            ? (socialProviders.length
                ? 'Usa uno de los proveedores habilitados o entra con tu correo si ya tienes cuenta. '
                : 'Versión en verificación. Acceso por invitación. ') +
                (import.meta.env.KOLIUM_AMPLIFY_MULTI_ATTACHMENTS ? 'Los archivos se guardan en privado.' : 'Los adjuntos aún no están habilitados en este entorno.')
            : 'Entorno aislado. Usa solo una cuenta, tareas y archivos de prueba. ' +
              (board && import.meta.env.KOLIUM_AMPLIFY_MULTI_ATTACHMENTS ? 'Puedes adjuntar varios archivos de hasta 10 MiB cada uno.' : 'Un adjunto por tarea, hasta 4 MiB.')}</p>}
        {message && <p role="alert">{message}</p>}
        {user ? <>
            <p>{user.email ?? 'Sesión de prueba iniciada'}</p>
            <form onSubmit={add} className="space-y-2">
                <label htmlFor="preview-title">Título de la tarea</label>
                <input id="preview-title" className="block border p-2" value={title} onChange={event => setTitle(event.target.value)} required maxLength={160} />
                <button className="rounded bg-indigo-700 px-3 py-2 text-white" disabled={loading}>Crear tarea</button>
            </form>
            {!board && <ul aria-label="Tareas">{tasks.map(task => <li key={task.id}><span>{task.title} · {task.status}</span>
                <div>
                    <label htmlFor={'file-' + task.id}>Adjuntar o reemplazar archivo</label>
                    <input id={'file-' + task.id} type="file" disabled={loading} onChange={event => {
                        const file = event.currentTarget.files?.[0];
                        event.currentTarget.value = '';
                        if (file) void run(async () => {
                            await api.attach(task.id, file);
                            setMessage('Adjunto guardado.');
                        });
                    }} />
                    <button type="button" disabled={loading} onClick={() => void run(async () => {
                        const file = await api.download(task.id);
                        const url = URL.createObjectURL(file.blob);
                        const link = document.createElement('a');
                        link.href = url;
                        link.download = file.filename;
                        document.body.append(link);
                        link.click();
                        link.remove();
                        setTimeout(() => URL.revokeObjectURL(url), 30_000);
                    })}>Descargar adjunto</button>
                </div>
            </li>)}</ul>}
            <button disabled={loading} onClick={() => void run(async () => {
                await api.signOut();
                setTasks([]);
                setTitle('');
                setUser(null);
            })}>Cerrar sesión</button>
        </> : <form onSubmit={login} className="space-y-2">
            <label htmlFor="preview-email">{import.meta.env.KOLIUM_AMPLIFY_PRIVATE_PRODUCTION ? 'Correo' : 'Correo de prueba'}</label>
            <input id="preview-email" name="email" type="email" autoComplete="username" className="block border p-2" required />
            <label htmlFor="preview-password">{import.meta.env.KOLIUM_AMPLIFY_PRIVATE_PRODUCTION ? 'Contraseña' : 'Contraseña de prueba'}</label>
            <input id="preview-password" name="password" type="password" autoComplete="current-password" className="block border p-2" required />
            <button className="rounded bg-indigo-700 px-3 py-2 text-white" disabled={loading}>Entrar</button>
        </form>}
        {!user && import.meta.env.KOLIUM_AMPLIFY_MCP && <p className="text-sm">¿Aún no tienes cuenta? <a className="font-semibold text-indigo-700 underline" href="/register">Crear cuenta de prueba</a></p>}
        {!user && api.beginSocialSignIn && socialButtons.some(([provider]) => socialProviders.includes(provider)) &&
            <div className="space-y-2" aria-label="Otras formas de entrar" role="group">
                {socialButtons.filter(([provider]) => socialProviders.includes(provider)).map(([provider, label]) =>
                    <button key={provider} type="button" className="block rounded border px-3 py-2" disabled={loading}
                        onClick={() => startSocialSignIn(provider)}>{label}</button>)}
            </div>}
        {loading && <p role="status">Cargando…</p>}
    </main>;
}
