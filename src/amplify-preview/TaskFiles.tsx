import { useEffect, useState } from 'react';
import type { PreviewApi } from './Preview';
import type { MultiAttachment } from './client';

type FileApi = Pick<PreviewApi, 'listFiles' | 'uploadFile' | 'fileDownloadUrl'>;

export function TaskFiles({ taskId, api, readOnly=false }: {taskId: string; api: FileApi; readOnly?:boolean}) {
    const [files, setFiles] = useState<MultiAttachment[] | null>(null);
    const [selected, setSelected] = useState<File[]>([]);
    const [pending, setPending] = useState(false);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    useEffect(() => {
        let live = true;
        void api.listFiles(taskId).then(result => { if (live) setFiles(result); },
            () => { if (live) setError('No se pudo cargar la lista de adjuntos.'); });
        return () => { live = false; };
    }, [api, taskId]);

    async function upload() {
        if (!selected.length || pending) return;
        setPending(true); setMessage(''); setError('');
        const saved: MultiAttachment[] = [];
        const failed: string[] = [];
        for (const file of selected) {
            try { saved.push(await api.uploadFile(taskId, file)); }
            catch { failed.push(file.name); }
        }
        if (saved.length) {
            setFiles(current => [...(current ?? []), ...saved]);
            setMessage(saved.length === 1 ? '1 archivo guardado.' : saved.length+' archivos guardados.');
        }
        if (failed.length) setError('No se pudieron guardar: '+failed.join(', ')+'.');
        setSelected([]); setPending(false);
    }

    async function download(id: string) {
        try {
            const href = await api.fileDownloadUrl(taskId,id);
            const link = document.createElement('a');
            link.href = href; link.rel = 'noreferrer';
            if (href.startsWith('blob:')) {
                const name=files?.find(item=>item.id===id)?.filename;
                link.download=name || 'adjunto-kolium';
            }
            document.body.append(link); link.click(); link.remove();
            if (href.startsWith('blob:')) window.setTimeout(()=> URL.revokeObjectURL(href),1000);
        } catch { setError('No se pudo descargar ese archivo.'); }
    }

    return <section aria-label="Archivos de la tarea" className="space-y-2 rounded-lg border p-3">
        <h3 className="font-semibold">Archivos adjuntos</h3>
        {!readOnly && <p className="text-sm">Hasta 10 MiB por archivo.</p>}
        {files?.length === 0 && <p>No hay archivos nuevos.</p>}
        {files && <ul className="space-y-1">{files.map(file => <li key={file.id} className="flex flex-wrap items-center gap-2">
            <span className="break-all">{file.filename}</span>
            <button type="button" className="rounded border px-2 py-1" onClick={() => void download(file.id)}
                aria-label={'Descargar '+file.filename}>Descargar</button>
        </li>)}</ul>}
        {!readOnly && <>
        <label className="block" htmlFor={'multi-files-' + taskId}>Elegir archivos</label>
        <input id={'multi-files-' + taskId} type="file" className="block w-full min-w-0 max-w-full" multiple disabled={pending} onChange={event => {
            const candidates = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = '';
            const accepted = candidates.filter(file => file.size > 0 && file.size <= 10485760).slice(0,10);
            setSelected(accepted);
            setError(accepted.length === candidates.length ? '' : 'Elige hasta 10 archivos por vez, de 1 byte a 10 MiB cada uno.');
        }}/>
        <button type="button" className="block rounded bg-indigo-700 px-3 py-2 text-white disabled:opacity-50"
            disabled={pending || !selected.length} onClick={() => void upload()}>
            {pending ? 'Guardando archivos…' : 'Guardar archivos' + (selected.length ? ' ('+selected.length+')' : '')}
        </button></>}
        {message && <p role="status">{message}</p>}
        {error && <p role="alert">{error}</p>}
    </section>;
}
