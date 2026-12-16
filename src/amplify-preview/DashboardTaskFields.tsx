import { Calendar, Calculator, FileText, Tag, User } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Task, TaskStatus } from '../types/Task';
import { estimationOptions, taskDateInputValue } from './taskFormDetails';

export const dashboardTaskInput = 'w-full min-w-0 rounded-xl border border-gray-300 bg-gray-50/50 px-4 py-3 transition-all duration-200 hover:bg-white focus:border-transparent focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-gray-600 dark:bg-gray-700/50 dark:text-gray-100 dark:hover:bg-gray-700';
const field = 'w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 py-2.5 transition-all hover:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700';

export function DashboardTaskLabel({htmlFor,children,icon}:{htmlFor:string;children:ReactNode;icon:ReactNode}) {
    return <label htmlFor={htmlFor} className="mb-2 flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-gray-300">{icon}{children}</label>;
}

export function DashboardTaskFields({task,editStatus,disabled}:{task?:Pick<Task,'dueDate'|'responsible'|'estimation'>;editStatus?:boolean;disabled:boolean}) {
    const {t}=useTranslation();
    const card='min-w-0 rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-700/20';
    const statuses: Array<[TaskStatus,string]>=[['Open','status_open'],['In Progress','status_in_progress'],['Review','status_review'],['Done','status_done']];
    return <fieldset disabled={disabled} className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className={card}><DashboardTaskLabel htmlFor="task-estimation" icon={<Calculator size={16} className="text-indigo-500"/>}>{t('tasks.estimation')}</DashboardTaskLabel>
            <select id="task-estimation" name="estimation" className={field} defaultValue={task?task.estimation??'':1}>
                <option value="">{t('tasks.no_estimation',{defaultValue:'Sin estimación'})}</option>
                {estimationOptions.map(value=><option key={value} value={value}>{value}</option>)}
            </select>
        </div>
        <div className={card}><DashboardTaskLabel htmlFor="task-responsible" icon={<User size={16} className="text-indigo-500"/>}>{t('tasks.responsible')}</DashboardTaskLabel>
            <input id="task-responsible" name="responsible" type="text" className={field} defaultValue={task?.responsible??''} maxLength={160}/>
        </div>
        {editStatus && <div className={card}><DashboardTaskLabel htmlFor="task-status" icon={<Tag size={16} className="text-indigo-500"/>}>{t('tasks.status')}</DashboardTaskLabel>
            <select id="task-status" name="status" className={field} defaultValue="Open">
                {statuses.map(([status,key])=><option key={status} value={status}>{t('tasks.'+key)}</option>)}
            </select>
        </div>}
        <div className={card}><DashboardTaskLabel htmlFor="task-due-date" icon={<Calendar size={16} className="text-indigo-500"/>}>{t('tasks.due_date')}</DashboardTaskLabel>
            <input id="task-due-date" name="dueDate" type="date" className={field} defaultValue={taskDateInputValue(task?.dueDate)}/>
        </div>
    </fieldset>;
}

export function DashboardTaskText({title,onTitle,description,onDescription}:{title:string;onTitle:(next:string)=>void;description?:string;onDescription?:(next:string)=>void}) {
    const {t}=useTranslation();
    return <>
        <div><DashboardTaskLabel htmlFor="task-title" icon={<FileText size={16} className="text-indigo-500"/>}>{t('tasks.title')}</DashboardTaskLabel>
            <input id="task-title" className={dashboardTaskInput+' text-lg font-medium'} value={title} onChange={event=>onTitle(event.target.value)} placeholder={t('tasks.placeholder_title')} required maxLength={160}/>
        </div>
        <div><DashboardTaskLabel htmlFor="task-description" icon={<FileText size={16} className="text-indigo-500"/>}>{t('tasks.description')}</DashboardTaskLabel>
            <textarea id="task-description" className={dashboardTaskInput+' min-h-[320px] resize-none'} name="description" value={description}
                onChange={onDescription?event=>onDescription(event.target.value):undefined} maxLength={20000} placeholder={t('tasks.placeholder_desc')}/>
        </div>
    </>;
}

export function DashboardTaskActions({close,disabled,edit}:{close?:()=>void;disabled:boolean;edit?:boolean}) {
    const {t}=useTranslation();
    return <div className="flex flex-wrap justify-end gap-3 border-t border-gray-200 bg-gray-50/50 p-4 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)] dark:border-gray-700 dark:bg-gray-800/50 sm:p-6">
        {close && <button type="button" data-testid="task-form-cancel-button" disabled={disabled} onClick={close} className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 font-bold text-gray-700 shadow-sm transition-all hover:bg-gray-100 active:scale-95 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600 sm:px-6">{t('common.cancel')}</button>}
        <button type="submit" data-testid="task-form-submit-button" disabled={disabled} className="rounded-xl bg-indigo-600 px-5 py-2.5 font-bold text-white shadow-lg shadow-indigo-500/25 transition-all hover:bg-indigo-700 active:translate-y-0.5 active:shadow-none disabled:opacity-50 dark:hover:bg-indigo-500 sm:px-8">{t(edit?'tasks.update_task':'tasks.create_task')}</button>
    </div>;
}
