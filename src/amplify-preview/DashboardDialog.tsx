import { useRef, type ReactNode } from 'react';
import { Tag } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../components/ui/dialog';

export function DashboardDialog({title,close,children,taskForm=false,profileForm=false,detail=false}:{title:string;close:()=>void;children:ReactNode;taskForm?:boolean;profileForm?:boolean;detail?:boolean}) {
    // Radix owns focus and Escape; restore focus to launchers even without a Radix Trigger.
    const opener = useRef<HTMLElement | null>(null);
    return <Dialog open onOpenChange={open => { if (!open) close(); }}>
        <DialogContent aria-describedby={undefined} onOpenAutoFocus={()=>{opener.current=document.activeElement instanceof HTMLElement?document.activeElement:null;}}
            onKeyDown={event=>{if(event.key==='Escape'&&event.currentTarget.contains(event.target as Node)){event.preventDefault();close();}}} onEscapeKeyDown={event=>{event.preventDefault();close();}} onCloseAutoFocus={event=>{ event.preventDefault(); opener.current?.focus(); }}
            className={`max-h-[90dvh] w-[calc(100vw-1.5rem)] overflow-y-auto rounded-xl bg-white text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100 ${taskForm?'max-w-md gap-0 p-0 md:max-w-4xl':profileForm?'max-w-2xl gap-0 p-0':detail?'max-w-2xl p-6 sm:p-8':'max-w-xl'}`}>
            <DialogHeader className={profileForm?'border-b border-gray-200 px-6 py-4 dark:border-gray-700':taskForm?'sticky top-0 z-10 border-b border-gray-200 bg-white p-6 dark:border-gray-700 dark:bg-gray-800':''}>
                <DialogTitle className={taskForm?'flex items-center justify-center gap-3 break-words px-6 text-xl font-bold':detail?'break-words pr-6 text-2xl font-bold':'break-words pr-6'}>
                    {taskForm && <span className="rounded-lg bg-indigo-50 p-2 text-indigo-600 dark:bg-indigo-900/50 dark:text-indigo-400"><Tag size={20}/></span>}{title}
                </DialogTitle>
            </DialogHeader>
            <div className="kolium-dashboard-dialog min-w-0">{children}</div>
        </DialogContent>
    </Dialog>;
}
