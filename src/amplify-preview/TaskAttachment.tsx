import { useEffect, useState } from 'react';
import type { PreviewApi } from './Preview';

type AttachmentApi = Pick<PreviewApi, 'attachmentInfo' | 'attach' | 'download'>;
type Details = NonNullable<Awaited<ReturnType<AttachmentApi['attachmentInfo']>>>;

export function TaskAttachment({ taskId, api, readOnly=false }: { taskId: string; api: AttachmentApi; readOnly?:boolean }) {
    const [info, setInfo] = useState<Details | null>(null);
    const [checked, setChecked] = useState(false);
    const [pending, setPending] = useState(false);
    const [file, setFile] = useState<File | null>(null);
    const [notice, setNotice] = useState('');
    const [failure, setFailure] = useState('');

    useEffect(() => {
        let live = true;
        void api.attachmentInfo(taskId).then(result => {
            if (live) { setInfo(result); setChecked(true); }
        }, () => { if (live) setNotice('No se pudo confirmar si ya hay un adjunto.'); });
        return () => { live = false; };
    }, [api, taskId]);

    async function run(action: () => Promise<void>) {
        if (pending) return;
        setPending(true); setFailure(''); setNotice('');
        try { await action(); }
        catch (error) { setFailure(error instanceof Error ? error.message : 'No se pudo completar la operación.'); }
        finally { setPending(false); }
    }

    return <section aria-label="Adjunto de la tarea" className="space-y-2 rounded-lg border p-3">
        <h3 className="font-semibold">Adjunto</h3>
        <p className="text-sm">Un archivo de hasta 4 MiB en este entorno de prueba.</p>
        {info ? <p><span className="break-all font-medium">{info.filename}</span> · {info.bytes.toLocaleString()} bytes</p> :
            checked ? <p>No hay un archivo adjunto.</p> : null}
        <form className="space-y-2" onSubmit={event => {
            event.preventDefault();
            if (!file) return;
            const form = event.currentTarget;
            void run(async () => {
                await api.attach(taskId, file);
                setFile(null);
                form.reset();
                setNotice('Adjunto guardado.');
                try {
                    const saved = await api.attachmentInfo(taskId);
                    setInfo(saved);
                    setChecked(true);
                } catch { setInfo(null); setChecked(false); }
            });
        }}>
            {!readOnly && <>
            <input id={'board-file-' + taskId} className="peer sr-only" type="file" disabled={pending}
                onChange={event => setFile(event.currentTarget.files?.[0] ?? null)} />
            <label htmlFor={'board-file-' + taskId} className="inline-block cursor-pointer rounded border px-3 py-2 peer-focus-visible:ring-2">
                Elegir archivo
            </label>
            {file && <p className="break-all text-sm">Seleccionado: {file.name}</p>}
            <button className="rounded bg-indigo-700 px-3 py-2 text-white disabled:opacity-50"
                    disabled={pending || !file}>{info || !checked ? 'Guardar o reemplazar adjunto' : 'Guardar adjunto'}</button></>}
            <div className="flex flex-wrap gap-2">
                <button className="rounded border px-3 py-2 disabled:opacity-50" type="button"
                    disabled={pending || (checked && !info)} onClick={() => void run(async () => {
                        const {blob, filename} = await api.download(taskId);
                        const href = URL.createObjectURL(blob);
                        const link = document.createElement('a');
                        link.href = href; link.download = filename;
                        document.body.append(link); link.click(); link.remove();
                        window.setTimeout(() => URL.revokeObjectURL(href), 30000);
                    })}>Descargar adjunto</button>
            </div>
        </form>
        {notice && <p role="status">{notice}</p>}
        {failure && <p role="alert">{failure}</p>}
    </section>;
}
