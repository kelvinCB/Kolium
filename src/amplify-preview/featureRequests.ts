import type { createClient } from '@aws-amplifygen3/backend-client-js';

export const requestTypes = {bug:'Reportar un problema',feature:'Sugerir una mejora',help:'Pedir ayuda'} as const;
export const requestPriorities = {Low:'Baja',Medium:'Media',High:'Alta'} as const;
export type RequestInput = {type:keyof typeof requestTypes; priority:keyof typeof requestPriorities; description:string};
export type FeatureRequest = RequestInput & {id:string; created_at:string|null};
const fields = 'id,type,priority,description,created_at';
export const requestPageSize = 25;
export const requestMaxLength = 4000;

export function createAmplifyFeatureRequests(backend: ReturnType<typeof createClient>) {
    async function owner() {
        const {data,error} = await backend.auth.getSession();
        if (error || !data.session?.user.id) throw new Error('Inicia sesión para usar las solicitudes.');
        return data.session.user.id;
    }
    async function confirmOwner(id: string) {
        if (await owner() !== id) throw new Error('La sesión cambió. Abre el panel de nuevo.');
    }
    return {
        async submit(input:RequestInput):Promise<FeatureRequest> {
            const description = input.description.trim();
            if (!description || description.length > requestMaxLength)
                throw new Error('Escribe una descripción de hasta 4,000 caracteres.');
            if (!Object.prototype.hasOwnProperty.call(requestTypes,input.type) || !Object.prototype.hasOwnProperty.call(requestPriorities,input.priority))
                throw new Error('Selecciona un tipo y una prioridad válidos.');
            const id = await owner();
            const {data,error} = await backend.from('feature_requests')
                .insert({description,type:input.type,priority:input.priority,user_id:id}).select(fields).single();
            if (error || !data) throw new Error('No se pudo confirmar el envío. Revisa Mis solicitudes antes de volver a enviarla.');
            await confirmOwner(id);
            return data as FeatureRequest;
        },
        async list(offset=0) {
            if (!Number.isSafeInteger(offset) || offset < 0) throw new Error('Página de solicitudes no válida.');
            const id = await owner();
            const {data,error} = await backend.from('feature_requests').select(fields).eq('user_id',id)
                .order('created_at',{ascending:false,nullsFirst:false}).order('id',{ascending:false}).range(offset,offset+requestPageSize);
            if (error || !data) throw new Error('No se pudieron cargar tus solicitudes.');
            await confirmOwner(id);
            return {rows:(data as FeatureRequest[]).slice(0,requestPageSize),hasMore:data.length>requestPageSize};
        },
    };
}
