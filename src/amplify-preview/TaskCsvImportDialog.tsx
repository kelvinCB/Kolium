import { useRef, useState, type ChangeEvent } from 'react';
import { DashboardDialog } from './DashboardDialog';
import { taskCsvImportFromFile, type ImportTask } from './taskCsvImport';

export function TaskCsvImportDialog({ close, submit }: {
    close: () => void;
    submit: (tasks: ImportTask[], importKey: string) => Promise<number>;
}) {
    const [draft, setDraft] = useState<{tasks:ImportTask[];importKey:string} | null>(null);
    const [error, setError] = useState('');
    const [saved, setSaved] = useState<number | null>(null);
    const [busy, setBusy] = useState(false);
    const locked = useRef(false);

    async function choose(event: ChangeEvent<HTMLInputElement>) {
        if (locked.current) return;
        const file = event.target.files?.[0];
        event.target.value = '';
        setDraft(null); setSaved(null); setError('');
        if (!file) return;
        locked.current = true;
        setBusy(true);
        try { setDraft(await taskCsvImportFromFile(file)); }
        catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo leer el CSV.'); }
        finally { locked.current = false; setBusy(false); }
    }

    async function confirm() {
        if (!draft || locked.current) return;
        locked.current = true;
        setBusy(true); setError('');
        try { setSaved(await submit(draft.tasks,draft.importKey)); }
        catch { setError('No se pudo confirmar la importación. Puedes reintentar con el mismo archivo sin crear otra copia.'); }
        finally { locked.current = false; setBusy(false); }
    }

    return <DashboardDialog title="Importar tareas" close={()=>{if(!locked.current) close();}}>
        <div className="space-y-4 p-6">
            <p>Usa un CSV de Kolium. Se crean copias privadas en tu cuenta con subtareas y tiempos. No se reemplazan tareas existentes ni se importan adjuntos o comentarios.</p>
            <label className="block space-y-2">
                <span>Archivo CSV de Kolium</span>
                <input type="file" accept=".csv,text/csv" disabled={busy}
                    className="block max-w-full rounded border p-2" onChange={event=>void choose(event)}/>
            </label>
            {draft && saved===null && <p role="status">Listas para importar: {draft.tasks.length} tareas. No se guardó nada todavía.</p>}
            {saved!==null && <p role="status">Importación confirmada: {saved} tareas.</p>}
            {error && <p role="alert">{error}</p>}
            <div className="flex flex-wrap justify-end gap-2">
                <button type="button" disabled={busy} className="rounded border px-3 py-2" onClick={close}>{saved===null?'Cancelar':'Cerrar'}</button>
                {draft && saved===null && <button type="button" disabled={busy} className="rounded bg-indigo-700 px-3 py-2 text-white"
                    onClick={()=>void confirm()}>Importar {draft.tasks.length} tareas</button>}
            </div>
        </div>
    </DashboardDialog>;
}
