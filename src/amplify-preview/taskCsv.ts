import Papa from 'papaparse';
import type { Task, TimeEntry } from '../types/Task';
import { TIMER_LIMIT_MS } from './timer';
import { taskDateInputValue } from './taskFormDetails';

export const taskCsvFields = ['id', 'title', 'description', 'status', 'createdAt', 'dueDate',
    'parentId', 'childIds', 'totalTimeSpent', 'timeEntries', 'estimation', 'responsible'];

export type CsvTimeRow = { task_id: string | number; start_time: string; end_time: string | null };

export function serializeTasksCsv(tasks: readonly Task[], rows: readonly CsvTimeRow[], now = Date.now()) {
    const entries = new Map(tasks.map(task => [task.id, [] as TimeEntry[]]));
    const totals = new Map<string, { closed: number; active: number }>();
    for (const row of rows) {
        const taskEntries = entries.get(String(row.task_id));
        if (!taskEntries) continue;
        const startTime = Date.parse(row.start_time);
        const rawEnd = row.end_time === null ? now : Date.parse(row.end_time);
        if (!Number.isFinite(startTime) || !Number.isFinite(rawEnd) || (row.end_time !== null && rawEnd < startTime)) {
            throw new Error('No se pudo verificar el historial de tiempo.');
        }
        const duration = row.end_time === null ? Math.min(TIMER_LIMIT_MS, Math.max(0, rawEnd - startTime)) : rawEnd - startTime;
        taskEntries.push({ startTime, endTime: startTime + duration, duration });
        const key = String(row.task_id);
        const total = totals.get(key) ?? { closed: 0, active: 0 };
        if (row.end_time === null) total.active = Math.max(total.active, duration);
        else total.closed += Math.min(TIMER_LIMIT_MS, duration);
        totals.set(key, total);
    }
    const csv = tasks.map(task => {
        const history = entries.get(task.id)!;
        // Closed/migrated rows can be longer than our current timer cap. Match the board timer
        // for the aggregate while preserving the original timestamps in exported history.
        history.sort((a, b) => a.startTime - b.startTime);
        const parts = totals.get(task.id);
        const total = Math.max(task.timeTracking.totalTimeSpent, parts?.closed ?? 0) + (parts?.active ?? 0);
        return [task.id, task.title, task.description, task.status, task.createdAt.toISOString(),
            task.dueDate ? taskDateInputValue(task.dueDate) + 'T00:00:00.000Z' : '', task.parentId ?? '', task.childIds.join(';'),
            total, JSON.stringify(history), task.estimation ?? '', task.responsible ?? ''];

    });
    return Papa.unparse({ fields: taskCsvFields, data: csv }, { escapeFormulae: /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/u });
}

export function downloadTasksCsv(csv: string, now = new Date()) {
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'tasks-' + now.toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.csv';
    document.body.appendChild(link);
    try { link.click(); }
    finally { link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
