import { DashboardTaskActions, DashboardTaskFields, DashboardTaskText } from './DashboardTaskFields';
import { taskFormDetails, type TaskFormDetails } from './taskFormDetails';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FormEvent, ReactNode } from 'react';
import { DashboardHeader, type DashboardView } from './DashboardHeader';
import { DashboardTaskDetail } from './DashboardTaskDetail';
import { TIMER_LIMIT_MS, timerElapsed, type TimerState } from './timer';
import { DashboardError } from './DashboardError';
import { DashboardDialog } from './DashboardDialog';
import { PreviewTaskTimer } from './PreviewTaskTimer';
import { TaskAi } from './TaskAi';
import { TaskFiles } from './TaskFiles';
import { TaskAttachment } from './TaskAttachment';
import { TimeStatsView } from '../components/TimeStatsView';
import { TaskBoard } from '../components/TaskBoard';
import { TaskTree } from '../components/TaskTree';
import { treeWithContext } from './taskTreeView';
import { useTheme } from '../contexts/ThemeContext';
import type { Task, TaskStatus } from '../types/Task';
import { canCompleteTask } from '../utils/taskUtils';
import type { BoardComment, BoardTimerSummary, TaskLocation } from './tasks';
import type { PreviewApi } from './Preview';
import '../i18n';

type BoardApi = Pick<PreviewApi, 'listBoardTasks' | 'listBoardTimers' | 'editBoardTask' | 'moveBoardTask' | 'addBoardSubtask' | 'listBoardComments' | 'addBoardComment' | 'taskTimer' | 'timeStatistics' | 'listFiles' | 'uploadFile' | 'fileDownloadUrl' | 'attachmentInfo' | 'attach' | 'download' | 'askAi' | 'listTrash' | 'setTrash'>;
const button = 'rounded bg-indigo-700 px-3 py-2 text-white disabled:opacity-50';

export function BoardLoading({ dark, production, statusText }: { dark: boolean; production: boolean; statusText?: string }) {
    const shell = dark ? 'bg-gray-900 text-gray-100' : 'bg-gradient-to-br from-slate-50 to-blue-50 text-gray-900';
    const panel = dark ? 'border-gray-700 bg-gray-800' : 'border-gray-200 bg-white';
    const placeholder = dark ? 'bg-gray-700' : 'bg-slate-200';
    return <section aria-label="Kolium" className={`min-h-screen ${shell}`}>
        <span role="status" className="sr-only">{statusText ?? (production ? 'Cargando el tablero…' : 'Cargando el tablero de prueba…')}</span>
        <div aria-hidden="true">
            <header className={`flex h-16 items-center gap-3 border-b px-4 sm:px-6 lg:px-8 ${panel}`}>
                <img src="/favicon.png" alt="" width="40" height="40" className="h-10 w-10 rounded-lg object-contain"/>
                <span className="text-xl font-bold">Kolium</span>
                <div className={`ml-auto hidden h-8 w-32 rounded-lg sm:block ${placeholder}`}/>
            </header>
            <div className="grid min-w-0 grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 lg:px-8">
                {[0, 1, 2].map(column => <div key={column}
                    className={`min-w-0 space-y-4 rounded-xl border p-4 ${panel}`}>
                    <div className={`h-4 w-24 rounded ${placeholder}`}/>
                    {[0, 1].map(row => <div key={row} className={`h-12 rounded-lg ${placeholder}`}/>)}
                </div>)}
            </div>
        </div>
    </section>;
}


function TaskEditor({ task, allTasks, api, onSaved, onStatus, onRefresh, close }: {
    task: Task; allTasks: Task[]; api: BoardApi; onRefresh: () => Promise<void>; onSaved: (title: string, description: string, details: TaskFormDetails) => void; close: () => void; onStatus: (status: Task['status'], state:TimerState) => void;
}) {
    const [title, setTitle] = useState(task.title);
    const [description, setDescription] = useState(task.description);
    const [filesRevision, setFilesRevision] = useState(0);
    const [subtask, setSubtask] = useState('');
    const [parentId, setParentId] = useState(task.parentId ?? '');
    const [taskStatus, setTaskStatus] = useState(task.status);
    useEffect(() => { setTaskStatus(task.status); }, [task.status]);
    const excluded = new Set([task.id]);
    const expand = (parent: string) => {
        for (const child of allTasks.filter(row => row.parentId === parent)) {
            if (!excluded.has(child.id)) { excluded.add(child.id); expand(child.id); }
        }
    };
    expand(task.id);
    const [draft, setDraft] = useState('');
    const [comments, setComments] = useState<BoardComment[] | null>(null);
    const [pending, setPending] = useState(false);
    const [message, setMessage] = useState('');
    const [failure, setFailure] = useState('');
    useEffect(() => {
        let live = true;
        void api.listBoardComments(task.id).then(data => {
            if (live) setComments(data);
        }, () => { if (live) setFailure('No se pudieron cargar los comentarios.'); });
        return () => { live = false; };
    }, [api, task.id]);

    async function run(event: FormEvent, operation: () => Promise<void>) {
        event.preventDefault();
        if (pending) return;
        setPending(true); setFailure(''); setMessage('');
        try { await operation(); }
        catch (error) { setFailure(error instanceof Error ? error.message : 'No se pudo completar la operación.'); }
        finally { setPending(false); }
    }

    return <section aria-label="Editar tarea" className="min-w-0 space-y-5 p-4 sm:p-6">
        <form className="space-y-6" onSubmit={event => void run(event, async () => {
            const details = taskFormDetails(event.currentTarget);
            await api.editBoardTask(task.id, {title, description, details});
            onSaved(title.trim(), description, details);
            setMessage('Cambios guardados.');
        })}>
            <DashboardTaskText title={title} onTitle={setTitle} description={description} onDescription={setDescription}/>
            <DashboardTaskFields task={task} disabled={pending}/>
            <DashboardTaskActions disabled={pending || !title.trim()} close={close} edit/>
        </form>
        <form className="space-y-2" onSubmit={event => void run(event, async () => {
            if (taskStatus === 'Done' && !canCompleteTask(task, allTasks)) throw new Error('Termina las subtareas antes de completar esta tarea.');
            await api.moveBoardTask(task.id, {parentId:parentId || null,status:taskStatus});
            await onRefresh();
            setMessage('Organización guardada.');
        })}>
            <label className="block" htmlFor="preview-task-parent">Tarea padre</label>
            <select id="preview-task-parent" className="block w-full rounded border p-2" value={parentId}
                onChange={event => setParentId(event.target.value)}>
                <option value="">Sin tarea padre</option>
                {allTasks.filter(row => !excluded.has(row.id)).map(row => <option key={row.id} value={row.id}>{row.title}</option>)}
            </select>
            <label className="block" htmlFor="preview-task-status">Estado</label>
            <select id="preview-task-status" className="block w-full rounded border p-2" value={taskStatus}
                onChange={event => setTaskStatus(event.target.value as TaskStatus)}>
                {(['Open','In Progress','Review','Done'] as const).map(status => <option key={status}>{status}</option>)}
            </select>
            <button className={button} disabled={pending}>Guardar organización</button>
        </form>
        <form className="space-y-2" onSubmit={event => void run(event, async () => {
            await api.addBoardSubtask(task.id,subtask);
            setSubtask('');
            await onRefresh();
            setMessage('Subtarea guardada.');
        })}>
            <label className="block">Título de subtarea<input className="block w-full rounded border p-2" required maxLength={160}
                value={subtask} onChange={event => setSubtask(event.target.value)} /></label>
            <button className={button} disabled={pending || !subtask.trim()}>Crear subtarea</button>
        </form>
        <PreviewTaskTimer taskId={task.id} taskStatus={task.status} operate={api.taskTimer} onStatus={onStatus} />
        {import.meta.env.KOLIUM_AMPLIFY_AI && api.askAi && <TaskAi taskId={task.id} title={title} description={description}
            ask={api.askAi} apply={setDescription}
            attach={import.meta.env.KOLIUM_AMPLIFY_MULTI_ATTACHMENTS ? async file => {
                await api.uploadFile(task.id,file);
                setFilesRevision(previous => previous + 1);
            } : undefined} />}
        {import.meta.env.KOLIUM_AMPLIFY_MULTI_ATTACHMENTS && <TaskFiles key={filesRevision} taskId={task.id} api={api} />}
        {!import.meta.env.KOLIUM_AMPLIFY_PRIVATE_PRODUCTION && (import.meta.env.KOLIUM_AMPLIFY_MULTI_ATTACHMENTS
            ? <details><summary>Adjunto de la versión anterior</summary><TaskAttachment taskId={task.id} api={api} /></details>
            : <TaskAttachment taskId={task.id} api={api} />)}
        <h3 className="font-semibold">Comentarios</h3>
        {comments && !comments.length && <p>Aún no hay comentarios.</p>}
        {comments && <ul aria-label="Comentarios de la tarea" className="space-y-1">{comments.map(comment =>
            <li key={comment.id} className="whitespace-pre-wrap break-words rounded border p-2">{comment.content}</li>)}</ul>}
        <form className="space-y-2" onSubmit={event => void run(event, async () => {
            await api.addBoardComment(task.id, draft);
            setDraft('');
            setMessage('Comentario guardado.');
            try { setComments(await api.listBoardComments(task.id)); }
            catch { setFailure('El comentario se guardó, pero no se pudo actualizar la lista.'); }
        })}>
            <label className="block" htmlFor="preview-new-comment">Nuevo comentario</label>
            <textarea id="preview-new-comment" className="block w-full rounded border p-2"
                required maxLength={5000} value={draft} onChange={event => setDraft(event.target.value)} />
            <button className={button} disabled={pending || comments === null || !draft.trim()}>Publicar comentario</button>
        </form>
        {message && <p role="status">{message}</p>}
        {failure && <p role="alert">{failure}</p>}
    </section>;
}

function AddSubtaskDialog({parent,save,close}:{parent:Task;save:(title:string)=>Promise<void>;close:()=>void}) {
    const {t}=useTranslation();
    const [title,setTitle]=useState('');
    const [pending,setPending]=useState(false);
    const [error,setError]=useState('');
    const inFlight=useRef(false);
    async function submit(event:FormEvent){
        event.preventDefault();
        if(inFlight.current||!title.trim())return;
        inFlight.current=true;setPending(true);setError('');
        try{await save(title.trim());close();}
        catch(cause){setError(cause instanceof Error?cause.message:'No se pudo guardar la subtarea.');}
        finally{inFlight.current=false;setPending(false);}
    }
    return <DashboardDialog title={t('tasks.add_subtask')} taskForm close={()=>{if(!inFlight.current)close();}}>
        <form onSubmit={event=>void submit(event)}>
            <div className="space-y-4 p-4 sm:p-6">
                <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 dark:border-indigo-500/30 dark:bg-indigo-900/20">
                    <p className="text-xs font-bold uppercase tracking-wider text-indigo-800 dark:text-indigo-300">{t('tasks.subtask_mode')}</p>
                    <p className="break-words text-sm">{parent.title}</p>
                    <p className="text-xs text-indigo-700 dark:text-indigo-300">{t('tasks.subtask_desc')}</p>
                </div>
                <label htmlFor="child-task-title" className="block text-sm font-semibold">{t('tasks.title')}</label>
                <input id="child-task-title" className="w-full rounded-xl border px-4 py-3" value={title} required maxLength={160} disabled={pending}
                    placeholder={t('tasks.placeholder_title')} onChange={event=>setTitle(event.target.value)}/>
                {error && <p role="alert">{error}</p>}
            </div>
            <DashboardTaskActions disabled={pending} close={close}/>
        </form>
    </DashboardDialog>;
}

export function ParityBoard({ api, onTitleSaved, production = false, controls }: { api: BoardApi; onTitleSaved: (id: string, title: string) => void; production?: boolean; controls?: {account:ReactNode; renderAccount?: (visibleTaskIds: readonly string[]) => ReactNode; openCreate:()=>void} }) {
    const [tasks, setTasks] = useState<Task[] | null>(null);
    const [failed, setFailed] = useState(false);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [mode,setMode]=useState<'detail'|'edit'|'child'>('detail');
    function openDetail(id:string){setMode('detail');setSelectedId(id);}
    function openEdit(id:string){setMode('edit');setSelectedId(id);}
    const [tracked,setTracked]=useState<Record<string,{running:boolean;total:number;anchor:number;atAnchor:number}>>({});
    const [timerReady,setTimerReady]=useState(false);
    const [now,setNow]=useState(0);
    const operations=useRef(new Set<string>());
    const [busy,setBusy]=useState(new Set<string>());
    const updates=useRef(0);
    function applyTimer(id:string,state:TimerState){
        const anchor=performance.now();
        updates.current++;
        setTracked(previous=>({...previous,[id]:{running:!!state.startedAt,total:state.totalMs,anchor,
            atAnchor:timerElapsed(state,0)-state.totalMs}}));
        setNow(anchor);
        setTasks(current=>current?.map(row=>row.id===id?{...row,status:state.status}:row)??null);
    }
    const trackingActive=Object.values(tracked).some(value=>value.running);
    useEffect(()=>{
        if(!trackingActive)return;
        const tick=window.setInterval(()=>setNow(performance.now()),1000);
        return()=>window.clearInterval(tick);
    },[trackingActive]);
    const activateTimers=api.listBoardTimers;
    function installTimers(summary:BoardTimerSummary){
        const anchor=performance.now(), wall=Date.now();
        setTracked(Object.fromEntries(Object.entries(summary).map(([id,value])=>[id,{running:value.startedAt!==null,total:value.totalMs,
            anchor,atAnchor:value.startedAt===null?0:Math.max(0,wall-value.startedAt)}])));
        setNow(anchor);setTimerReady(true);
    }
    function elapsedFor(task:Task){
        const item=tracked[task.id];
        return Math.max(task.timeTracking.totalTimeSpent,item?.total??0)
            +(item?.running?Math.min(TIMER_LIMIT_MS,item.atAnchor+Math.max(0,now-item.anchor)):0);
    }
    async function operateInline(id:string,action:'start'|'pause'){
        if(operations.current.has(id))return;
        operations.current.add(id);setBusy(new Set(operations.current));setBoardError('');
        try{applyTimer(id,await api.taskTimer(id,action));}
        catch{setActionError('No se pudo confirmar el cambio del temporizador.');}
        finally{operations.current.delete(id);setBusy(new Set(operations.current));}
    }
    const { theme } = useTheme();
    const [view,setView] = useState<DashboardView>(() => {
        try {const saved = localStorage.getItem('kolium-amplify-task-view') ?? localStorage.getItem('taskflow_view'); return saved === 'tree' || saved === 'stats' ? saved : 'board';}
        catch {return 'board';}
    });
    const [expanded,setExpanded] = useState(new Set<string>());
    const [filterExpansion,setFilterExpansion] = useState<{key:string;collapsed:Set<string>}>({key:'',collapsed:new Set()});
    function chooseView(next:DashboardView) {
        setView(next);
        try {localStorage.setItem('kolium-amplify-task-view',next);} catch { /* The view still works without storage. */ }
    }
    function toggle(set:Set<string>, id:string) {
        const next=new Set(set);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
    }
    const [boardError, setBoardError] = useState('');
    const [actionError,setActionError]=useState('');
    const [trashOpen, setTrashOpen] = useState(false);
    const [trash, setTrash] = useState<Array<{id:string;title:string}>>([]);
    const [trashBusy,setTrashBusy] = useState(false);
    const trashEnabled=import.meta.env.KOLIUM_AMPLIFY_TRASH_ACTIONS && !!api.setTrash && !!api.listTrash;
    async function showTrash() {
        if (!api.listTrash || trashBusy) return;
        if (trashOpen) { setTrashOpen(false); return; }
        setTrashBusy(true);setBoardError('');
        try { setTrash(await api.listTrash());setTrashOpen(true); }
        catch { setActionError('No se pudo cargar la papelera.'); }
        finally {setTrashBusy(false);}
    }
    async function updateTrash(id:string,restore:boolean) {
        if(!api.setTrash || !api.listTrash || trashBusy)return;
        setTrashBusy(true);setBoardError('');
        try {
            await api.setTrash(id,restore);
            if(!restore && selectedId===id)setSelectedId(null);
            await refresh();
            if(trashOpen)setTrash(await api.listTrash());
        }catch{setActionError('No se pudo completar. Revisa si hay un temporizador activo o una tarea padre en papelera.');}
        finally {setTrashBusy(false);}
    }
    const [search, setSearch] = useState('');
    const [status, setStatus] = useState<TaskStatus | ''>('');
    const query = search.trim().toLowerCase();
    const displayTasks=(tasks??[]).map(row=>{
        const isActive=!!tracked[row.id]?.running;
        return row.timeTracking.isActive===isActive?row:{...row,timeTracking:{...row.timeTracking,isActive}};
    });
    const lookup=new Map(displayTasks.map(row=>[row.id,row]));
    const timerProps=timerReady?{authoritativeTimer:true,timerBusy:(id:string)=>busy.has(id),
        onStartTimer:(id:string)=>void operateInline(id,'start'),onPauseTimer:(id:string)=>void operateInline(id,'pause'),
        getElapsedTime:(id:string)=>{const row=lookup.get(id);return row?elapsedFor(row):0;}}:{};
    const shown = displayTasks.filter(task => (!status || task.status === status) &&
        (!query || task.title.toLowerCase().includes(query) || task.description.toLowerCase().includes(query)));
    const filterKey = status + ':' + query;
    const filtered = Boolean(status || query);
    const tree = view==='tree' ? treeWithContext(displayTasks,shown) : undefined;
    const collapsedForFilter = filterExpansion.key===filterKey ? filterExpansion.collapsed : new Set<string>();
    const treeExpansion = filtered && tree ? new Set([...tree.parents].filter(id=>!collapsedForFilter.has(id))) : expanded;
    function toggleBranch(id:string) {
        if (!filtered) setExpanded(previous=>toggle(previous,id));
        else setFilterExpansion(previous=>({key:filterKey,collapsed:toggle(previous.key===filterKey ? previous.collapsed : new Set(),id)}));
    }
    const selected=selectedId?lookup.get(selectedId):undefined;
    const refresh = async () => {
        const revision=updates.current;
        const timerLoad=activateTimers?.().catch(()=>null);
        setTasks(await api.listBoardTasks());
        const timerRows=await timerLoad;
        if(timerRows && updates.current===revision)installTimers(timerRows);
    };
    async function change(id: string, patch: Partial<TaskLocation>) {
        setBoardError('');
        try { await api.moveBoardTask(id,patch); await refresh(); }
        catch { setActionError('No se pudo mover la tarea. Revisa la tarea padre y las subtareas sin terminar.'); }
    }

    useEffect(() => {
        let live = true;
        void api.listBoardTasks().then(data => { if (live) setTasks(data); }, () => { if (live) setFailed(true); });
        const revision=updates.current;
        void api.listBoardTimers?.().then(result=>{if(live&&updates.current===revision)installTimers(result);},
            ()=>{if(live)setBoardError('Los temporizadores del tablero no cargaron. Puedes usarlos al editar una tarea.');});
        return () => { live = false; };
    }, [api]);

    if (failed) return <p role="alert">{production ? 'No se pudo cargar el tablero.' : 'No se pudo cargar el tablero de prueba.'}</p>;
    if (tasks === null) return <BoardLoading dark={theme === 'dark'} production={production}/>;

    return <section aria-label={production ? 'Tablero de Kolium' : 'Tablero de prueba de Kolium'}
        className={`min-h-screen ${theme === 'dark' ? 'bg-gray-900 text-gray-100' : 'bg-gradient-to-br from-slate-50 to-blue-50 text-gray-900'}`}>
        <DashboardHeader account={controls?.renderAccount?.(shown.map(task => task.id)) ?? controls?.account} openCreateForm={controls?.openCreate ?? (()=>{})}
            searchTerm={search} handleSearchChange={setSearch} status={status} setStatus={setStatus} view={view} setView={chooseView}/>
        {!production && <p className="px-4 py-2 text-sm">Tablero de Kolium · entorno privado de prueba</p>}
        {actionError && <DashboardError message={actionError} close={()=>setActionError('')}/>}
        {boardError && <p className="px-4 py-2" role="alert">{boardError}</p>}
        {trashEnabled && <div className="px-4 py-1 text-right lg:px-8">
            <button type="button" aria-expanded={trashOpen} disabled={trashBusy} onClick={() => void showTrash()}
                className="rounded-lg px-3 py-2 text-sm text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700">Abrir papelera</button>
            {trashOpen && <DashboardDialog title="Papelera" close={()=>void showTrash()}>
                {trash.length===0 && <p>No hay tareas en la papelera.</p>}
                <ul className="space-y-2">{trash.map(item=><li key={item.id}>{item.title} <button type="button"
                    className="rounded-lg border px-3 py-2" disabled={trashBusy} onClick={() => void updateTrash(item.id,true)}>Restaurar</button></li>)}</ul>
            </DashboardDialog>}
        </div>}
        {!shown.length && filtered && view!=='stats' && <p role="status" className="mx-6 mt-2">No hay tareas que coincidan.</p>}
        <main className="min-w-0">
        {view==='stats' ? <div data-testid="stats-view-container" className="overflow-auto p-6"><TimeStatsView getTimeStatistics={api.timeStatistics} showLoadErrors /></div>
            : tree ? <section data-testid="tree-view-container" className="space-y-2 overflow-auto p-6" aria-label="Tareas en árbol">
                {filtered && !!shown.length && <p className="text-sm">También se muestran las tareas padre de los resultados.</p>}
                <TaskTree nodes={tree.nodes} allTasks={displayTasks} {...timerProps}
                    expandedNodes={treeExpansion} onToggleExpand={toggleBranch}
                    onStatusChange={(id,status)=>void change(id,{status})}
                    onEdit={task=>openEdit(task.id)} onTaskClick={openDetail} onAddChild={id=>{setMode('child');setSelectedId(id);}}
                    recoverableDelete={trashEnabled} compactIndent
                    onDelete={trashEnabled ? id=>void updateTrash(id,false) : undefined} showError={setActionError} />
            </section>
            : <div data-testid="board-view-container" className="overflow-auto"><TaskBoard tasks={shown} allTasks={displayTasks} {...timerProps} onEdit={task => openEdit(task.id)}
                onTaskClick={openDetail} onCreateTask={controls?.openCreate}
                recoverableDelete={trashEnabled}
                onDelete={trashEnabled ? id=>void updateTrash(id,false) : undefined}
                onStatusChange={(id,status) => void change(id,{status})} showError={setActionError} /></div>}
        </main>
        {selected && mode==='detail' && <DashboardTaskDetail key={selected.id} task={selected} allTasks={displayTasks} api={api}
            elapsed={elapsedFor(selected)} close={()=>setSelectedId(null)} edit={()=>openEdit(selected.id)} showChild={openDetail} production={production}/>}
        {selected && mode==='child' && <AddSubtaskDialog key={selected.id} parent={selected} close={()=>setSelectedId(null)}
            save={async title=>{
                await api.addBoardSubtask(selected.id,title);
                setExpanded(previous=>new Set([...previous,selected.id]));
                try{await refresh();}
                catch{setBoardError('La subtarea se creó, pero no se pudo actualizar el tablero.');}
            }}/>}
        {selected && mode==='edit'  && <DashboardDialog title={selected.title} taskForm close={()=>setSelectedId(null)}><TaskEditor key={selected.id} task={selected} allTasks={tasks} api={api} onRefresh={refresh} close={() => setSelectedId(null)}
            onStatus={(_,state)=>applyTimer(selected.id,state)}
            onSaved={(title, description, details) => {
                setTasks(current => current?.map(task => task.id === selected.id ? {
                    ...task, title, description, dueDate: details.dueDate ? new Date(details.dueDate + 'T00:00:00') : undefined,
                    estimation: details.estimation ?? undefined, responsible: details.responsible || undefined,
                } : task) ?? null);
                onTitleSaved(selected.id, title);
            }} /></DashboardDialog>}
    </section>;
}
