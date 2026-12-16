import * as Dialog from '@radix-ui/react-dialog';
import { AlertCircle, X } from 'lucide-react';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';

export function DashboardError({message,close}:{message:string;close:()=>void}) {
    const {t}=useTranslation();
    const opener=useRef<HTMLElement|null>(null);
    return <Dialog.Root open onOpenChange={open=>{if(!open)close();}}>
        <Dialog.Portal>
            <Dialog.Overlay data-testid="error-modal-overlay" className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm" />
            <Dialog.Content data-testid="error-modal" role="alertdialog"
                onOpenAutoFocus={()=>{opener.current=document.activeElement as HTMLElement|null;}}
                onCloseAutoFocus={event=>{event.preventDefault();opener.current?.focus();}}
                onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();}}}
                className="fixed left-1/2 top-1/2 z-[61] max-h-[90dvh] w-[calc(100vw-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl bg-white text-gray-900 shadow-2xl dark:border dark:border-gray-800 dark:bg-gray-900 dark:text-gray-100">
                <div className="h-1.5 w-full bg-red-600 dark:bg-red-500" />
                <div className="p-6 sm:p-8">
                    <Dialog.Close data-testid="error-modal-close-button" className="absolute right-4 top-4 rounded-full p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800" aria-label={t('common.close',{defaultValue:'Close'})}><X size={18}/></Dialog.Close>
                    <div className="flex flex-col items-center space-y-4 text-center">
                        <div className="rounded-2xl bg-red-50 p-4 text-red-600 dark:bg-red-500/10 dark:text-red-500"><AlertCircle size={32} aria-hidden="true" data-testid="error-modal-icon" /></div>
                        <Dialog.Title data-testid="error-modal-title" className="text-2xl font-extrabold tracking-tight">{t('common.error')}</Dialog.Title>
                        <Dialog.Description data-testid="error-modal-message" className="break-words text-base font-medium text-gray-600 dark:text-gray-400">{message}</Dialog.Description>
                    </div>
                    <Dialog.Close data-testid="error-modal-ok-button" className="mt-8 w-full rounded-xl bg-red-600 px-4 py-3.5 font-bold text-white shadow-lg shadow-red-600/20 hover:bg-red-700 dark:bg-red-500 dark:hover:bg-red-400">OK</Dialog.Close>
                </div>
            </Dialog.Content>
        </Dialog.Portal>
    </Dialog.Root>;
}
