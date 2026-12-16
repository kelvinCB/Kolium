import { useEffect, useState, type FormEvent } from 'react';
import { Calendar, CheckCircle, Clock, Edit2, User, Calculator } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { useTranslation } from 'react-i18next';
import { TaskIdBadge } from '../components/ui/TaskIdBadge';
import { extractAttachments } from '../utils/attachmentUtils';
import { formatDate, formatTime, getStatusColor, isTaskOverdue } from '../utils/taskUtils';
import type { Task } from '../types/Task';
import { DashboardDialog } from './DashboardDialog';
import type { PreviewApi } from './Preview';
import type { BoardComment } from './tasks';
import { TaskFiles } from './TaskFiles';
import { TaskAttachment } from './TaskAttachment';

type Api=Pick<PreviewApi,'listBoardComments'|'addBoardComment'|'attachmentInfo'|'attach'|'download'|'listFiles'|'uploadFile'|'fileDownloadUrl'>;
const statusKey={Open:'status_open','In Progress':'status_in_progress',Review:'status_review',Done:'status_done'};
export function DashboardTaskDetail({task,allTasks,api,elapsed,close,edit,showChild,production}:{
    task:Task;allTasks:Task[];api:Api;elapsed:number;close:()=>void;edit:()=>void;showChild:(id:string)=>void;production:boolean;
}) {
    const {t}=useTranslation();
    const [comments,setComments]=useState<BoardComment[]|null>(null);
    const [comment,setComment]=useState('');
    const [busy,setBusy]=useState(false);
    const [error,setError]=useState('');
    const children=allTasks.filter(child=>child.parentId===task.id);
    const {text}=extractAttachments(task.description||'');
    useEffect(()=>{
        let active=true;
        void api.listBoardComments(task.id).then(rows=>{if(active)setComments(rows);},()=>{
            if(active)setError('No se pudieron cargar los comentarios.');
        });
        return()=>{active=false;};
    },[api,task.id]);
    function addComment(event:FormEvent){
        event.preventDefault();
        if(busy||!comment.trim())return;
        setBusy(true);setError('');
        void api.addBoardComment(task.id,comment).then(async()=>{
            setComment('');
            try{setComments(await api.listBoardComments(task.id));}
            catch{setError('El comentario se guardó, pero no se pudo actualizar la lista.');}
        },()=>setError('No se pudo guardar el comentario.')).finally(()=>setBusy(false));
    }
    return <DashboardDialog title={task.title} detail close={close}>
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                    <TaskIdBadge id={task.id} size="lg"/>
                    <span className={`rounded-full border px-2.5 py-0.5 text-sm font-medium ${getStatusColor(task.status)}`}>{t('tasks.'+statusKey[task.status])}</span>
                </div>
                <button type="button" data-testid="task-detail-edit-button" onClick={edit} className="flex items-center gap-2 rounded-lg bg-indigo-50 px-3 py-1.5 text-sm font-medium text-indigo-700 hover:bg-indigo-100 dark:bg-gray-700 dark:text-indigo-400 dark:hover:bg-gray-600"><Edit2 size={14}/>{t('common.edit')}</button>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-sm text-gray-500 dark:text-gray-400">
                <span className="flex items-center gap-1.5"><Calendar size={14}/>{t('tasks.created')} {formatDate(task.createdAt)}</span>
                {task.dueDate && <span className={`flex items-center gap-1.5 ${isTaskOverdue(task)?'font-medium text-red-500':''}`}><Calendar size={14}/>{t('tasks.due')} {formatDate(task.dueDate)}</span>}
            </div>
            {((task.estimation??0)>0 || task.responsible) && <div className="space-y-3">
                {(task.estimation??0)>0 && <p className="flex items-center gap-2" data-testid="task-detail-estimation"><Calculator size={16} className="text-indigo-500"/>{t('tasks.estimation')}: {task.estimation}</p>}
                {task.responsible && <p className="flex items-center gap-2 break-words" data-testid="task-detail-responsible"><User size={16} className="shrink-0 text-indigo-500"/>{t('tasks.responsible')}: {task.responsible}</p>}
            </div>}
            <hr className="border-gray-200 dark:border-gray-700"/>
            <section className="space-y-2">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">{t('tasks.description')}</h3>
                {text?<div className="markdown-preview break-words text-gray-700 dark:text-gray-300">
                    <ReactMarkdown skipHtml components={{
                        img:({alt})=>alt?<span>{alt}</span>:null,
                        p:({children})=><p className="mb-2 whitespace-pre-wrap">{children}</p>,
                        ul:({children})=><ul className="mb-2 list-disc pl-5">{children}</ul>,
                        ol:({children})=><ol className="mb-2 list-decimal pl-5">{children}</ol>,
                        pre:({children})=><pre className="max-w-full overflow-x-auto rounded bg-gray-100 p-2 dark:bg-gray-700">{children}</pre>,
                    }}>{text}</ReactMarkdown>
                </div>:<p className="italic text-gray-400">{t('tasks.no_description')}</p>}
            </section>
            {import.meta.env.KOLIUM_AMPLIFY_MULTI_ATTACHMENTS ? <TaskFiles taskId={task.id} api={api} readOnly/> : !production && <TaskAttachment taskId={task.id} api={api} readOnly/>}
            <hr className="border-gray-200 dark:border-gray-700"/>
            <section aria-label="Comentarios de la tarea" className="space-y-3">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Comentarios</h3>
                {comments?.length===0 && <p className="text-sm">Aún no hay comentarios.</p>}
                {!!comments?.length && <ul className="space-y-2">{comments.map(row=><li key={row.id} className="whitespace-pre-wrap break-words rounded-lg bg-gray-50 p-3 dark:bg-gray-700/50">{row.content}</li>)}</ul>}
                <form onSubmit={addComment} className="space-y-2">
                    <label className="block text-sm font-medium" htmlFor="task-detail-comment">Nuevo comentario</label>
                    <textarea id="task-detail-comment" className="block w-full rounded-lg border p-2" value={comment} onChange={event=>setComment(event.target.value)} maxLength={5000} required/>
                    <button type="submit" disabled={busy||comments===null||!comment.trim()} className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">Publicar comentario</button>
                </form>
                {error && <p role="alert">{error}</p>}
            </section>
            <div className="grid grid-cols-1 gap-4 rounded-lg bg-gray-50 p-4 sm:grid-cols-2 dark:bg-gray-700/50">
                <div className="space-y-1"><div className="flex items-center gap-2 text-sm font-medium"><Clock size={16} className="text-indigo-500"/>{t('tasks.time_spent')}</div>
                    <p className="text-lg font-semibold" data-testid="task-detail-time-spent">{formatTime(elapsed)}</p></div>
                <div className="space-y-1"><div className="flex items-center gap-2 text-sm font-medium"><CheckCircle size={16} className="text-green-500"/>{t('tasks.subtasks')}</div>
                    <p className="text-lg font-semibold">{children.length}</p>
                    {!!children.length && <ul className="space-y-1">{children.map(child=><li key={child.id}><button type="button" className="max-w-full break-words text-left text-sm text-indigo-700 hover:underline dark:text-indigo-300" onClick={()=>showChild(child.id)}>{child.title}</button></li>)}</ul>}
                </div>
            </div>
        </div>
    </DashboardDialog>;
}
