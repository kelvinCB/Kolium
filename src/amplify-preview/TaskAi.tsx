import { useEffect, useRef, useState } from 'react';
import type { AiMode, AiResult } from './client';

type Props = {
    taskId: string; title: string; description: string;
    ask: (id: string, mode: AiMode, input: string, signal?: AbortSignal) => Promise<AiResult>;
    apply: (suggestion: string) => void;
    draft?: boolean;
    attach?: (file: File) => Promise<void>;
};

export function TaskAi({taskId,title,description,ask,apply,attach,draft = false}: Props) {
    const controller = useRef<AbortController | null>(null);
    const attaching = useRef(false);
    const [mode,setMode] = useState<AiMode | null>(null);
    const [suggestion,setSuggestion] = useState('');
    const [prompt,setPrompt] = useState('');
    const [image,setImage] = useState<Blob | null>(null);
    const [imageUrl,setImageUrl] = useState('');
    const [status,setStatus] = useState('');
    const [failure,setFailure] = useState('');
    const [uploading,setUploading] = useState(false);
    useEffect(() => () => controller.current?.abort(), []);
    useEffect(() => {
        if (!image) { setImageUrl(''); return; }
        const url = URL.createObjectURL(image);
        setImageUrl(url);
        return () => URL.revokeObjectURL(url);
    },[image]);
    async function generate(which: AiMode, input: string) {
        if (controller.current || attaching.current || !input.trim()) return;
        const current = new AbortController();
        controller.current=current;
        setMode(which); setFailure(''); setStatus('');
        if (which === 'image') setImage(null);
        else setSuggestion('');
        try {
            const result = await ask(taskId,which,input.trim(),current.signal);
            if (current.signal.aborted) return;
            if (result.kind === 'image') setImage(result.blob);
            else setSuggestion(result.suggestion);
        } catch (error) {
            if (!current.signal.aborted) setFailure(error instanceof Error ? error.message : 'No se completó la solicitud.');
        } finally {
            controller.current=null;
            if (!current.signal.aborted) setMode(null);
        }
    }
    async function saveImage() {
        if (!image || !attach || attaching.current || controller.current) return;
        attaching.current=true; setUploading(true); setFailure('');
        try {
            await attach(new File([image],'imagen-kolium-ai.png',{type:'image/png'}));
            setImage(null);
            setStatus(draft ? 'Imagen preparada. Aún no se ha subido.' : 'Imagen adjuntada.');
        } catch { setFailure('No se pudo adjuntar la imagen.'); }
        finally { attaching.current=false; setUploading(false); }
    }
    const busy=mode!==null || uploading;
    const button='rounded border px-2 py-1 disabled:opacity-50';
    return <section aria-label="Asistente de IA" className="space-y-2 rounded border p-3">
        <h3 className="font-semibold">Asistente de IA</h3>
        <p className="text-sm">Solo el texto de la acción se envía a OpenAI. Revisa el resultado antes de guardar.</p>
        <div className="flex flex-wrap gap-2">
            <button type="button" className={button} disabled={busy || !title.trim()} onClick={() => void generate('description',title)}>Generar descripción</button>
            <button type="button" className={button} disabled={busy || !description.trim() || description.trim().length > 5000}
                onClick={() => void generate('rewrite',description)}>Mejorar redacción</button>
        </div>
        {description.trim().length > 5000 && <p className="text-sm">Para corregir, usa una descripción de hasta 5,000 caracteres.</p>}
        {suggestion && <div>
            <p className="whitespace-pre-wrap break-words">{suggestion}</p>
            <button type="button" className={button} disabled={busy} onClick={() => {
                apply(suggestion); setSuggestion(''); setStatus('Sugerencia aplicada al borrador. Guarda los cambios cuando esté listo.');
            }}>Usar sugerencia</button>
        </div>}
        <label className="block">Describe la imagen
            <input value={prompt} onChange={event => setPrompt(event.target.value)} maxLength={800} className="block w-full rounded border p-2" />
        </label>
        <button type="button" className={button} disabled={busy || !prompt.trim()} onClick={() => void generate('image',prompt)}>Generar imagen</button>
        {imageUrl && <div className="space-y-2">
            <img src={imageUrl} alt="Imagen generada para la tarea" className="max-h-64 rounded" />
            <a href={imageUrl} download="imagen-kolium-ai.png" className={button}>Descargar imagen</a>
            {attach && <button type="button" className={button} disabled={busy} onClick={() => void saveImage()}>Adjuntar imagen</button>}
        </div>}
        {busy && <p role="status">{uploading ? 'Adjuntando imagen…' : 'Generando…'}</p>}
        {status && <p role="status">{status}</p>}
        {failure && <p role="alert">{failure}</p>}
    </section>;
}
