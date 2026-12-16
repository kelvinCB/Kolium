import { useEffect, useRef, useState } from 'react';
import { timerElapsed } from './timer';
import type { TimerAction, TimerState } from './timer';
import type { TaskStatus } from '../types/Task';

function formatTime(ms: number) {
    const seconds = Math.floor(ms / 1000);
    return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
        .map(part => String(part).padStart(2, '0')).join(':');
}

export function PreviewTaskTimer({taskId, taskStatus, operate, onStatus}: {
    taskId: string;
    taskStatus?: TaskStatus;
    operate: (id: string, action: TimerAction) => Promise<TimerState>;
    onStatus: (status: TaskStatus,state:TimerState) => void;
}) {
    const [timer, setTimer] = useState<TimerState | null>(null);
    const [elapsedSinceRead, setElapsedSinceRead] = useState(0);
    const [failed, setFailed] = useState('');
    const [pending, setPending] = useState(false);
    const base = useRef(0);
    const operation = useRef(false);
    const live = useRef(false);
    const apply = (state: TimerState) => { base.current = performance.now(); setElapsedSinceRead(0); setTimer(state); };

    useEffect(() => {
        let active = true;
        live.current = true;
        void operate(taskId,'read').then(state => { if (active) apply(state); },
            () => { if (active) setFailed('No se pudo recuperar el temporizador.'); });
        return () => { active = false; live.current = false; };
    }, [operate,taskId,taskStatus]);

    useEffect(() => {
        if (!timer?.startedAt) return;
        const interval = window.setInterval(() => setElapsedSinceRead(performance.now() - base.current), 250);
        return () => window.clearInterval(interval);
    }, [timer]);

    async function run(action: TimerAction) {
        if (operation.current) return;
        operation.current = true; setPending(true); setFailed('');
        try {
            const state = await operate(taskId, action);
            if (live.current) { apply(state); onStatus(state.status,state); }
        } catch { if (live.current) setFailed('No se pudo confirmar el cambio del temporizador.'); }
        finally { operation.current = false; if (live.current) setPending(false); }
    }

    return <section aria-label="Temporizador de la tarea" className="space-y-2 rounded-lg border p-3">
        <h3 className="font-semibold">Temporizador</h3>
        {timer && <>
            <time className="block font-mono" data-testid="preview-timer-elapsed">{formatTime(timerElapsed(timer, elapsedSinceRead))}</time>
            {timer.status !== 'Done' && taskStatus !== 'Done' && <button type="button" className="rounded border px-3 py-2" disabled={pending}
                onClick={() => void run(timer.startedAt ? 'pause' : 'start')}>
                {timer.startedAt ? 'Pausar temporizador' : 'Iniciar temporizador'}
            </button>}
        </>}
        {failed && <><p role="alert">{failed}</p><button type="button" disabled={pending} onClick={() => void run('read')}>Consultar temporizador</button></>}
    </section>;
}
