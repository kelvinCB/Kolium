import { useEffect, useState, type FormEvent } from 'react';
import { requestMaxLength, requestPageSize, requestPriorities, requestTypes, type RequestInput, type FeatureRequest, type createAmplifyFeatureRequests } from './featureRequests';

export function FeatureRequestsPanel({api,embedded=false}:{embedded?:boolean;api:ReturnType<typeof createAmplifyFeatureRequests>}) {
    const [open,setOpen] = useState(embedded);
    const [rows,setRows] = useState<FeatureRequest[]>([]);
    const [more,setMore] = useState(false);
    const [offset,setOffset] = useState(0);
    const [loaded,setLoaded] = useState(false);
    const [pending,setPending] = useState(false);
    const [success,setSuccess] = useState('');
    const [error,setError] = useState('');
    const [description,setDescription] = useState('');
    const [kind,setKind] = useState<RequestInput['type']>('bug');
    const [priority,setPriority] = useState<RequestInput['priority']>('Medium');
    const errorText = (cause:unknown) => cause instanceof Error ? cause.message : 'No se pudo completar la solicitud.';
    const button = 'rounded border border-gray-400 px-3 py-2 disabled:opacity-50';

    async function load(next=0) {
        setPending(true);
        setError('');
        try {
            const result=await api.list(next);
            setRows(result.rows);
            setMore(result.hasMore);
            setOffset(next);
            setLoaded(true);
        } catch(cause) {setError(errorText(cause));}
        finally {setPending(false);}
    }
    async function submit(event:FormEvent) {
        event.preventDefault();
        if (pending || !description.trim()) return;
        setPending(true);
        setSuccess('');
        setError('');
        try {
            const saved=await api.submit({type:kind,priority,description});
            setDescription('');
            setSuccess('Solicitud guardada.');
            setRows(current=>offset===0 ? [saved,...current.filter(x=>x.id!==saved.id)] : [saved]);
            try {
                const result=await api.list();
                setRows(result.rows);
                setMore(result.hasMore);
                setOffset(0);
                setLoaded(true);
            } catch {setError('La solicitud se guardó, pero no se pudo actualizar la lista.');}
        } catch(cause) {setError(errorText(cause));}
        finally {setPending(false);}
    }
    useEffect(()=>{
        if(!embedded)return;
        let active=true;
        void api.list(0).then(result=>{if(active){setRows(result.rows);setMore(result.hasMore);setLoaded(true);}},
            cause=>{if(active)setError(cause instanceof Error?cause.message:'No se pudo cargar la lista.');});
        return()=>{active=false;};
    },[api,embedded]);
    return <section aria-label="Ayuda y solicitudes" className={embedded?"space-y-3":"space-y-3 rounded-lg border p-4"}>
        {!embedded && <button type="button" className={button} aria-expanded={open} aria-controls="kolium-requests"
            disabled={pending} onClick={()=>{setOpen(!open); if(!open) void load();}}>Ayuda y solicitudes</button>}
        {open && <div id="kolium-requests" className="grid min-w-0 gap-5 md:grid-cols-2">
            <form className="min-w-0 space-y-3" onSubmit={event=>void submit(event)}>
                <h2 className="text-lg font-semibold">Nueva solicitud</h2>
                <div><label htmlFor="request-type" className="block">Tipo</label>
                    <select id="request-type" className="block w-full rounded border p-2" value={kind} disabled={pending}
                        onChange={e=>setKind(e.target.value as RequestInput['type'])}>
                        {Object.entries(requestTypes).map(([value,label])=><option key={value} value={value}>{label}</option>)}
                    </select>
                </div>
                <div><label htmlFor="request-priority" className="block">Prioridad</label>
                    <select id="request-priority" className="block w-full rounded border p-2" value={priority} disabled={pending}
                        onChange={e=>setPriority(e.target.value as RequestInput['priority'])}>
                        {Object.entries(requestPriorities).map(([value,label])=><option key={value} value={value}>{label}</option>)}
                    </select>
                </div>
                <label className="block">Descripción de la solicitud
                    <textarea className="block w-full rounded border p-2" rows={4} maxLength={requestMaxLength}
                        required disabled={pending} value={description} onChange={e=>setDescription(e.target.value)} />
                </label>
                <button className={button} disabled={pending||!description.trim()}>Enviar solicitud</button>
                {success && <p role="status">{success}</p>}
                {error && <p role="alert">{error}</p>}
            </form>
            <section aria-label="Mis solicitudes" className="min-w-0 space-y-3">
                <h2 className="text-lg font-semibold">Mis solicitudes</h2>
                {pending && <p role="status">Cargando solicitudes…</p>}
                {!pending && loaded && !rows.length && <p>No tienes solicitudes todavía.</p>}
                {rows.length>0 && <ul className="space-y-2">{rows.map(row=><li key={row.id} className="rounded border p-3">
                    <div className="text-sm font-medium">{requestTypes[row.type]} · {requestPriorities[row.priority]}</div>
                    <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{row.description}</p>
                    {row.created_at && <time dateTime={row.created_at}>{new Date(row.created_at).toLocaleDateString('es-DO')}</time>}
                </li>)}</ul>}
                <div className="flex flex-wrap gap-2">
                    <button type="button" className={button} disabled={pending} onClick={()=>void load()}>Actualizar solicitudes</button>
                    {offset>0 && <button type="button" className={button} disabled={pending} onClick={()=>void load(offset-requestPageSize)}>Anteriores</button>}
                    {more && <button type="button" className={button} disabled={pending} onClick={()=>void load(offset+requestPageSize)}>Siguientes</button>}
                </div>
            </section>
        </div>}
    </section>;
}
