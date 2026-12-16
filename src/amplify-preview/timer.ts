import type { createClient } from '@aws-amplifygen3/backend-client-js';
import type { TaskStatus } from '../types/Task';

export const TIMER_LIMIT_MS = 8 * 60 * 60 * 1000;
const statuses = new Set<TaskStatus>(['Open', 'In Progress', 'Review', 'Done']);
export type TimerState = { startedAt: string | null; serverNow: string; totalMs: number; status: TaskStatus };
export type TimerAction = 'read' | 'start' | 'pause';

export function timerElapsed(timer: TimerState, sinceRead: number): number {
    if (!timer.startedAt) return timer.totalMs;
    const current = Date.parse(timer.serverNow) - Date.parse(timer.startedAt) + Math.max(0, sinceRead);
    return timer.totalMs + Math.min(TIMER_LIMIT_MS, Math.max(0, current));
}

export function createPreviewTimer(backend: ReturnType<typeof createClient>) {
    return async (id: string, action: TimerAction): Promise<TimerState> => {
        if (!/^[1-9][0-9]{0,18}$/.test(id) || BigInt(id) > 9223372036854775807n) throw new Error('Tarea inválida.');
        const { data: auth, error: authError } = await backend.auth.getSession();
        const owner = auth.session?.user.id;
        if (authError || !owner) throw new Error('Inicia sesión para usar el temporizador.');
        const { data, error } = await backend.rpc('kolium_task_timer', { p_task: id, p_action: action });
        const timer = data as TimerState | null;
        if (error || !timer || !Number.isSafeInteger(timer.totalMs) || timer.totalMs < 0 ||
            !Number.isFinite(Date.parse(timer.serverNow)) || !statuses.has(timer.status) ||
            (timer.startedAt !== null && !Number.isFinite(Date.parse(timer.startedAt)))) {
            throw new Error('No se pudo confirmar el estado del temporizador.');
        }
        const { data: after, error: afterError } = await backend.auth.getSession();
        if (afterError || after.session?.user.id !== owner) throw new Error('La sesión cambió.');
        return timer;
    };
}
