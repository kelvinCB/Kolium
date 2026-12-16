import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, HelpCircle, LogOut, Upload, User } from 'lucide-react';
import { DashboardAvatar } from './DashboardAvatar';
import type { ProfileFields } from './profile';
import { useTranslation } from 'react-i18next';

export function DashboardAccountMenu({email,identity,avatar,profile,help,exportTasks,importTasks,signOut,busy}:{
    email?:string;identity?:ProfileFields|null;avatar?:string; profile?:()=>void;help?:()=>void;exportTasks?:()=>void;importTasks?:()=>void;signOut:()=>void;busy:boolean;
}) {
    const { t }=useTranslation();
    const [open,setOpen]=useState(false);
    const container=useRef<HTMLDivElement>(null);
    const trigger=useRef<HTMLButtonElement>(null);
    useEffect(()=>{
        if(!open) return;
        const closeOutside=(event:PointerEvent)=>{if(!container.current?.contains(event.target as Node)) setOpen(false);};
        const closeEscape=(event:KeyboardEvent)=>{if(event.key==='Escape'){setOpen(false);trigger.current?.focus();}};
        document.addEventListener('pointerdown',closeOutside);
        document.addEventListener('keydown',closeEscape);
        return()=>{document.removeEventListener('pointerdown',closeOutside);document.removeEventListener('keydown',closeEscape);};
    },[open]);
    const name=identity?.display_name?.trim()||identity?.username||email?.split('@')[0];
    const icon=<DashboardAvatar src={avatar} name={name} username={identity?.username}/>;
    const action=(operation:()=>void)=>{setOpen(false); trigger.current?.focus(); operation();};
    const row='flex w-full items-center gap-3 px-4 py-3 text-left text-sm hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-50';
    return <div ref={container} className="relative shrink-0">
        <button type="button" ref={trigger} data-testid="account-menu-button" aria-expanded={open} aria-label={t('account.my_account')}
            className={`flex items-center gap-2 rounded-lg border border-gray-200 bg-white p-2 text-gray-800 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-700 dark:text-white dark:hover:bg-gray-600 lg:px-4 ${open?'ring-2 ring-indigo-500 dark:ring-yellow-500':''}`}
            onClick={()=>setOpen(value=>!value)}>
            {icon}
            <span className="hidden lg:inline">{t('account.my_account')}</span><ChevronDown size={16} className="hidden lg:inline"/>
        </button>
        {open && <div className="absolute right-0 top-full z-50 mt-2 w-64 max-w-[80vw] overflow-hidden rounded-xl border border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-800">
            {(name||email) && <div className="flex items-center gap-3 border-b border-gray-200 bg-gray-50 px-4 py-3 dark:border-gray-700 dark:bg-gray-900/60">
                {icon}<div className="min-w-0"><p className="truncate text-sm font-semibold">{name}</p>{email && <p className="break-all text-xs text-gray-600 dark:text-gray-400">{email}</p>}</div>
            </div>}
            {profile && <button type="button" className={row} onClick={()=>action(profile)}><User size={16}/>{t('account.my_profile')}</button>}
            {exportTasks && <button type="button" className={row} disabled={busy} onClick={()=>action(exportTasks)}><Download size={16}/>{t('account.export_tasks')}</button>}
            {importTasks && <button type="button" className={row} disabled={busy} onClick={()=>action(importTasks)}><Upload size={16}/>{t('account.import_tasks')}</button>}
            {help && <button type="button" className={row} onClick={()=>action(help)}><HelpCircle size={16}/>Ayuda y solicitudes</button>}
            <button type="button" className={row} disabled={busy} onClick={()=>action(signOut)}><LogOut size={16}/>{t('auth.logout')}</button>
        </div>}
    </div>;
}
