import { normalizeLinkedInProfile } from '../utils/linkedin';
import type { createClient } from '@aws-amplifygen3/backend-client-js';

export type ProfileFields = { username: string; display_name: string | null; about: string | null; linkedin: string | null };
const fields = 'username,display_name,about,linkedin';
const maxAvatar = 2 * 1024 * 1024;
const allowed = new Set(['image/png','image/jpeg']);
type Backend = ReturnType<typeof createClient>;

export function createPreviewProfile(backend: Backend) {
    async function session() {
        const {data,error}=await backend.auth.getSession();
        if(error || !data.session?.user.id || !data.session.access_token) throw new Error('Inicia sesión para usar el perfil.');
        return data.session;
    }
    async function assertSession(owner:string) {
        if((await session()).user.id!==owner) throw new Error('La sesión cambió.');
    }
    async function load(owner:string) {
        const {data,error}=await backend.from('profiles').select(fields).eq('id',owner).maybeSingle();
        if(error) throw new Error('No se pudo cargar el perfil.');
        return data as ProfileFields|null;
    }
    async function avatarRequest(method:'GET'|'PUT', file?:File) {
        const auth=await session();
        const response=await fetch('/api/preview/avatars/'+encodeURIComponent(auth.user.id), {
            method, body:file, credentials:'same-origin', cache:'no-store', redirect:'error',
            headers:{'X-Kolium-Session':auth.access_token,...(file?{'Content-Type':'application/octet-stream'}:{})},
        });
        await assertSession(auth.user.id);
        return response;
    }
    return {
        async load():Promise<ProfileFields|null> {
            const owner=(await session()).user.id;
            const profile=await load(owner);
            await assertSession(owner);
            return profile;
        },
        async save(values:ProfileFields):Promise<ProfileFields> {
            const owner=(await session()).user.id;
            const username=values.username.trim();
            const display_name=values.display_name?.trim()||null;
            const about=values.about?.trim()||null;
            if(!/^[A-Za-z0-9_.-]{3,40}$/.test(username) || (display_name?.length??0)>80 || (about?.length??0)>500) {
                throw new Error('Revisa el usuario, el nombre y la biografía.');
            }
            const exists=await load(owner);
            await assertSession(owner);
            const linkedin=values.linkedin === (exists?.linkedin ?? null)
                ? exists?.linkedin ?? null
                : normalizeLinkedInProfile(values.linkedin ?? '');
            const patch={username,display_name,about,...(linkedin !== exists?.linkedin ? {linkedin} : {})};
            const operation=exists
                ? backend.from('profiles').update(patch).eq('id',owner)
                : backend.from('profiles').insert({...patch,id:owner});
            const {data,error}=await operation.select(fields).single();
            await assertSession(owner);
            if(error || !data) throw new Error(error?.code==='23505'?'Ese usuario ya está en uso.':'No se pudo guardar el perfil.');
            return data as ProfileFields;
        },
        async avatar():Promise<Blob|null> {
            const response=await avatarRequest('GET');
            if(response.status===404) return null;
            if(!response.ok) throw new Error('No se pudo cargar la foto.');
            const blob=await response.blob();
            if(!allowed.has(blob.type) || !blob.size || blob.size>maxAvatar) throw new Error('La foto no es válida.');
            return blob;
        },
        async uploadAvatar(file:File) {
            if(!allowed.has(file.type) || !file.size || file.size>maxAvatar) throw new Error('Elige una imagen PNG o JPEG de hasta 2 MiB.');
            const response=await avatarRequest('PUT',file);
            if(!response.ok) throw new Error(response.status===400?'La imagen no es válida.':'No se pudo guardar la foto.');
        },
    };
}
