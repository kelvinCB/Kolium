import { getAvatarColor } from '../lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '../components/ui/Avatar';
export function DashboardAvatar({name,username,src,size='small'}:{name?:string;username?:string;src?:string;size?:'small'|'large'}) {
    return <Avatar className={size==='large'?'h-24 w-24 border-4 border-white shadow-lg dark:border-gray-800':'h-8 w-8'}>
        {src && <AvatarImage src={src} alt="" className="object-cover" />}
        <AvatarFallback className={`${getAvatarColor(username||name||'U')} text-white ${size==='large'?'text-4xl':'text-sm'}`}>
            {(name||username||'U').charAt(0).toUpperCase()}
        </AvatarFallback>
    </Avatar>;
}
