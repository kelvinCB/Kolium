import { useEffect, useState } from 'react';
import type { createPreviewProfile, ProfileFields } from './profile';
type Api = ReturnType<typeof createPreviewProfile>;
type State = { owner: string; profile: ProfileFields|null; photo: Blob|null; url?:string; ready:boolean; error:string; photoError:string };
const empty = {profile:null,photo:null,ready:false,error:'',photoError:''};
export function useDashboardProfile(api:Api, owner:string|undefined) {
    const [record,setRecord]=useState<State|null>(null);
    const [image,setImage]=useState<{owner:string;photo:Blob;url:string}|null>(null);
    const current=record?.owner===owner && record ? record : empty;
    const photo=current.photo;
    useEffect(()=>{
        if(!owner)return;
        let active=true;
        void api.load().then(profile=>{
            if(!active)return;
            setRecord({owner,...empty,profile,ready:true});
            if(!profile)return;
            void api.avatar().then(photo=>{
                if(active)setRecord(previous=>previous?.owner===owner && !previous.photo ? {...previous,photo} : previous);
            },()=>{
                if(active)setRecord(previous=>previous?.owner===owner && !previous.photo ? {...previous,photoError:'No se pudo cargar la foto.'} : previous);
            });
        },()=>{
            if(active)setRecord({owner,...empty,error:'No se pudo cargar el perfil.'});
        });
        return()=>{active=false;};
    },[api,owner]);
    useEffect(()=>{
        if(!owner||!photo)return;
        const url=URL.createObjectURL(photo);
        setImage({owner,photo,url});
        return()=>URL.revokeObjectURL(url);
    },[owner,photo]);
    return {
        ...current, url:image && image.owner===owner && image.photo===photo ? image.url : undefined,
        acceptProfile(profile:ProfileFields){setRecord(previous=>owner && previous?.owner===owner?{...previous,profile}:previous);},
        acceptPhoto(photo:Blob){setRecord(previous=>owner && previous?.owner===owner?{...previous,photo,photoError:''}:previous);},
    };
}
