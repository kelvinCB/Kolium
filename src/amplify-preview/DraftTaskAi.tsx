import { TaskAi } from './TaskAi';
import type { AiMode, AiResult } from './client';

type Props = {
    owner: string; title: string; description: string;
    ask: (id: string, mode: AiMode, input: string, signal?: AbortSignal, owner?: string) => Promise<AiResult>;
    apply: (suggestion: string) => void;
    queue?: (file: File) => Promise<void>;
};

export function DraftTaskAi({owner,title,description,ask,apply,queue}: Props) {
    return <TaskAi taskId="draft" title={title} description={description}
        ask={(id,mode,input,signal)=>ask(id,mode,input,signal,owner)}
        apply={apply} attach={queue} draft />;
}
