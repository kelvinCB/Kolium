import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ImagePlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../contexts/ThemeContext';
import ImageCropModal from '../components/features/account/ImageCropModal';
import { AccountSettingsPanel, type PersonalAccessTokenApi } from '../components/features/account/AccountSettingsPanel';
import { DashboardAvatar } from './DashboardAvatar';
import type { createPreviewProfile, ProfileFields } from './profile';
import type { useDashboardProfile } from './useDashboardProfile';
import { ConnectedAccounts, type ConnectedAccountsProps } from './ConnectedAccounts';

const empty:ProfileFields={username:'',display_name:null,about:null,linkedin:null};
const field='block w-full rounded-lg border border-gray-200 bg-white p-2.5 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100 disabled:bg-gray-100 disabled:text-gray-500 dark:disabled:bg-gray-900 dark:disabled:text-gray-400';
const supported=new Set(['image/png','image/jpeg']);
export function ProfileEditor({api,connections,agents,email,state,close,initialTab='profile'}:{
    api:ReturnType<typeof createPreviewProfile>;connections?:ConnectedAccountsProps;agents?:PersonalAccessTokenApi;email?:string;
    state:ReturnType<typeof useDashboardProfile>;close:()=>void;
    initialTab?:'profile'|'connections'|'agents';
}) {
    const {t}=useTranslation();
    const {theme}=useTheme();
    const {profile,ready,url}=state;
    const [draft,setDraft]=useState<ProfileFields|null>(null);
    const form=draft??profile??empty;
    const [tab,setTab]=useState<'profile'|'connections'|'agents'>(initialTab);
    const [selected,setSelected]=useState<File|null>(null);
    const [source,setSource]=useState('');
    const [busy,setBusy]=useState(false);
    const [notice,setNotice]=useState('');
    const [error,setError]=useState('');
    const input=useRef<HTMLInputElement>(null);
    useEffect(()=>{
        if(!selected){setSource('');return;}
        const next=URL.createObjectURL(selected);
        setSource(next);
        return()=>URL.revokeObjectURL(next);
    },[selected]);
    function save(event:FormEvent) {
        event.preventDefault();
        if(busy||!ready)return;
        setBusy(true);setError('');setNotice('');
        void api.save(form).then(saved=>{state.acceptProfile(saved);close();},cause=>{
            setError(cause instanceof Error?cause.message:'No se pudo guardar el perfil.');
        }).finally(()=>setBusy(false));
    }
    function savePhoto(image:Blob) {
        if(busy)return;
        const file=new File([image],'avatar.jpg',{type:'image/jpeg'});
        setBusy(true);setError('');setNotice('');
        void api.uploadAvatar(file).then(()=>{state.acceptPhoto(file);setSelected(null);setNotice('Foto guardada.');},cause=>{
            setError(cause instanceof Error?cause.message:'No se pudo guardar la foto.');
        }).finally(()=>setBusy(false));
    }
    const name=profile?.display_name?.trim()||profile?.username||email?.split('@')[0];
    return <section aria-label={t('account.my_profile')} className="space-y-0">
        {(connections||agents) && <div className="flex flex-wrap gap-2 border-b border-gray-200 px-6 pt-4 dark:border-gray-700" aria-label={t('account.settings')}>
            <button type="button" aria-pressed={tab==='profile'} onClick={()=>setTab('profile')} className={`border-b-2 px-4 py-2 text-sm font-semibold ${tab==='profile'?'border-indigo-500 text-indigo-700 dark:text-indigo-300':'border-transparent'}`}>{t('account.my_profile')}</button>
            {connections && <button type="button" aria-pressed={tab==='connections'} onClick={()=>setTab('connections')} className={`border-b-2 px-4 py-2 text-sm font-semibold ${tab==='connections'?'border-indigo-500 text-indigo-700 dark:text-indigo-300':'border-transparent'}`}>{t('account.settings')}</button>}
            {agents && <button type="button" aria-pressed={tab==='agents'} onClick={()=>setTab('agents')} className={`border-b-2 px-4 py-2 text-sm font-semibold ${tab==='agents'?'border-indigo-500 text-indigo-700 dark:text-indigo-300':'border-transparent'}`}>Agentes conectados</button>}
        </div>}
        {tab==='agents' && agents ? <div className="p-6"><AccountSettingsPanel theme={theme} tokenApi={agents} shortLived
            title="Agentes conectados" description="Cada token solo puede crear tareas en esta cuenta. Revócalo cuando quieras." /></div> :
        tab==='connections' && connections ? <div className="p-6"><ConnectedAccounts {...connections}/></div> : <>
            <div className="h-36 bg-[linear-gradient(135deg,#6366f1_0%,#8b5cf6_100%)] dark:bg-[linear-gradient(135deg,#4f46e5_0%,#7c3aed_100%)]" />
            <div className="-mt-14 flex justify-center">
                <button type="button" disabled={!ready||!profile||busy} onClick={()=>input.current?.click()}
                    aria-label="Cambiar foto de perfil" className="group relative rounded-full disabled:cursor-default">
                    <DashboardAvatar size="large" src={url} username={profile?.username} name={name}/>
                    <span className="absolute inset-0 grid place-items-center rounded-full bg-black/40 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"><ImagePlus size={32}/></span>
                    {profile && <span className="absolute bottom-0 right-0 grid h-8 w-8 place-items-center rounded-full bg-black/60 text-white transition-opacity group-hover:opacity-0"><ImagePlus size={16}/></span>}
                </button>
                <input ref={input} type="file" className="hidden" accept="image/png,image/jpeg" aria-label="Seleccionar foto de perfil"
                    onChange={event=>{
                        const file=event.currentTarget.files?.[0];event.currentTarget.value='';
                        if(!file)return;
                        setError('');setNotice('');
                        if(!supported.has(file.type)||!file.size||file.size>10*1024*1024){setError('Elige una imagen PNG o JPEG de hasta 10 MiB.');return;}
                        setSelected(file);
                    }}/>
            </div>
            <form onSubmit={save} className="space-y-4 px-6 py-6">
                {!ready && !state.error && <p role="status">Cargando perfil…</p>}
                {(state.error||state.photoError||(!source&&error)) && <p role="alert">{state.error||(!source&&error)||state.photoError}</p>}
                {notice && <p role="status">{notice}</p>}
                <label className="block space-y-1.5 text-sm font-medium"><span>Nombre completo</span>
                    <input className={field} value={form.display_name??''} maxLength={80} disabled={!ready||busy} onChange={event=>setDraft({...form,display_name:event.target.value})}/>
                </label>
                <div className="grid gap-4 sm:grid-cols-2">
                    <label className="min-w-0 space-y-1.5 text-sm font-medium"><span>{t('account.email')}</span><input className={field} type="email" value={email??''} disabled readOnly/></label>
                    <label className="min-w-0 space-y-1.5 text-sm font-medium"><span>{t('account.username')}</span>
                        <input className={field} value={form.username} required minLength={3} maxLength={40} disabled={!ready||busy||!!profile}
                            onChange={event=>setDraft({...form,username:event.target.value})}/></label>
                </div>
                <label className="block space-y-1.5 text-sm font-medium"><span>Biografía</span>
                    <textarea className={field+' min-h-24'} value={form.about??''} maxLength={500} disabled={!ready||busy}
                        onChange={event=>setDraft({...form,about:event.target.value})}/></label>
                <p className="text-right text-xs text-gray-500 dark:text-gray-400">{(form.about??'').length}/500</p>
                <label className="block space-y-1.5"><span className="text-sm font-medium">LinkedIn</span>
                    <input className={field} inputMode="url" autoCapitalize="none" spellCheck={false} value={form.linkedin??''}
                        placeholder="https://www.linkedin.com/in/..." disabled={!ready||busy}
                        onChange={event=>setDraft({...form,linkedin:event.target.value})}/></label>
                <div className="flex flex-wrap justify-end gap-2"><button type="button" className="rounded-lg border px-4 py-2" onClick={close} disabled={busy}>{t('common.cancel')}</button>
                    <button disabled={!ready||busy} className="rounded-lg bg-indigo-600 px-4 py-2 text-white disabled:opacity-50">Guardar perfil</button></div>
            </form>
        </>}
        {source && <ImageCropModal image={source} maxOutputEdge={512} onCropComplete={savePhoto} isUploading={busy} error={error}
            onCancel={()=>{if(!busy){setSelected(null);setError('');}}}/>}
    </section>;
}
