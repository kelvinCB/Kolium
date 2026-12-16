import type { createClient } from '@aws-amplifygen3/backend-client-js';
import type { TaskStatus, TaskTimeStats } from '../types/Task';

type Period = 'day' | 'week' | 'month' | 'year' | 'custom';
const statuses = new Set<TaskStatus>(['Open', 'In Progress', 'Review', 'Done']);
const unavailable = 'No se pudieron cargar las estadísticas.';

export function statisticsRange(period: Period, start?: Date, end?: Date, now = new Date()) {
    const year = now.getFullYear();
    const month = now.getMonth();
    const day = now.getDate();
    if (period === 'custom') {
        if (!start || !end || !Number.isFinite(+start) || !Number.isFinite(+end) || start > end) {
            throw new Error('Elige un rango de fechas válido.');
        }
        return { start, end };
    }
    const first = period === 'year' ? new Date(year, 0, 1)
        : period === 'month' ? new Date(year, month, 1)
        : period === 'week' ? new Date(year, month, day - now.getDay())
        : new Date(year, month, day);
    return { start: first, end: now };
}

export function createAmplifyStatistics(backend: ReturnType<typeof createClient>) {
    return async (period: Period, from?: Date, to?: Date): Promise<TaskTimeStats[]> => {
        const { start, end } = statisticsRange(period, from, to);
        const before = await backend.auth.getSession();
        const owner = before.data?.session?.user.id;
        if (before.error || !owner) throw new Error('Inicia sesión para ver las estadísticas.');
        const { data, error } = await backend.rpc('kolium_time_statistics', {
            p_start: start.toISOString(), p_end: end.toISOString(),
        });
        const after = await backend.auth.getSession();
        if (error || !Array.isArray(data) || after.error || after.data?.session?.user.id !== owner) {
            throw new Error(unavailable);
        }
        return data.map(row => {
            const ms = typeof row.timeSpent === 'string' && /^\d+$/.test(row.timeSpent)
                ? Number(row.timeSpent) : row.timeSpent;
            if (typeof row.id !== 'string' || typeof row.title !== 'string' ||
                !statuses.has(row.status) || !Number.isSafeInteger(ms) || ms < 0) throw new Error(unavailable);
            return { id: row.id, title: row.title, status: row.status, timeSpent: ms, startDate: +start, endDate: +end };
        });
    };
}
