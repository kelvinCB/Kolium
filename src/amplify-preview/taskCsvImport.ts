import Papa from 'papaparse';
import { estimationOptions } from './taskFormDetails';
import type { TaskStatus } from '../types/Task';

const MAX_BYTES = 1024 * 1024;
export const TASK_CSV_PORTABLE_MAX_TASKS = 500;
const MAX_TIMES = 3000;
const statuses = new Set<TaskStatus>(['Open', 'In Progress', 'Review', 'Done']);
const baseline = ['id','title','description','status','createdAt','dueDate','parentId','childIds','totalTimeSpent','timeEntries'];
const allowed = new Set([...baseline,'estimation','responsible']);
const idPattern = /^[a-zA-Z0-9_-]{1,80}$/;
const isoPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
type ImportTime = { start: string; end: string };
export type ImportTask = {
    sourceId: string; sourceParent: string | null; title: string; description: string;
    status: TaskStatus; createdAt: string; dueDate: string | null; totalTimeSpent: number;
    estimation: number | null; responsible: string | null; timeEntries: ImportTime[];
};

function timestamp(value: string) {
    if (!isoPattern.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) {
        throw new Error('Fecha inválida en el CSV.');
    }
    return value;
}

export function parseTaskCsvImport(text: string): ImportTask[] {
    if (new TextEncoder().encode(text).length > MAX_BYTES) throw new Error('El CSV supera 1 MB.');
    const result = Papa.parse<string[]>(text, { delimiter:',', skipEmptyLines:'greedy' });
    const [headers, ...rows] = result.data;
    if (result.errors.length || !headers || headers.length !== new Set(headers).size ||
        !headers.every(header => allowed.has(header)) || !baseline.every(header => headers.includes(header))) {
        throw new Error('Elige un CSV exportado desde Kolium.');
    }
    if (!rows.length || rows.length > TASK_CSV_PORTABLE_MAX_TASKS) throw new Error('Podemos preparar entre 1 y 500 tareas por archivo.');
    const byId = new Map<string, ImportTask>();
    let timeCount = 0;
    for (const cells of rows) {
        if (cells.length !== headers.length) throw new Error('Hay una fila con columnas faltantes o adicionales.');
        const row = Object.fromEntries(headers.map((name, index) => [name, cells[index]]));
        const id = row.id;
        const title = row.title.trim();
        const description = row.description;
        const responsible = row.responsible?.trim() || null;
        const status = row.status as TaskStatus;
        const estimation = row.estimation ? Number(row.estimation) : null;
        const totalTimeSpent = Number(row.totalTimeSpent);
        if (!idPattern.test(id) || byId.has(id) || (row.parentId && !idPattern.test(row.parentId)) ||
            !title || title.length > 160 || description.length > 20000 || (responsible?.length ?? 0) > 160 ||
            !statuses.has(status) || (estimation !== null && !estimationOptions.some(value => value === estimation)) ||
            !/^\d{1,15}$/.test(row.totalTimeSpent) || !Number.isSafeInteger(totalTimeSpent) || /\u0000/.test(title+description+(responsible??''))) {
            throw new Error('El CSV contiene una tarea inválida o un identificador repetido.');
        }
        const createdAt = timestamp(row.createdAt);
        const dueDate = row.dueDate ? timestamp(row.dueDate).slice(0, 10) : null;
        let raw: unknown;
        try { raw = JSON.parse(row.timeEntries); }
        catch { throw new Error('Uno de los registros de tiempo tiene un formato inválido.'); }
        if (!Array.isArray(raw) || (timeCount += raw.length) > MAX_TIMES) {
            throw new Error('El CSV tiene demasiados registros de tiempo o un formato inválido.');
        }
        const timeEntries = raw.map((value: unknown) => {
            if (!value || typeof value !== 'object') throw new Error('Registro de tiempo inválido.');
            const { startTime, endTime, duration } = value as Record<string, unknown>;
            if (typeof startTime !== 'number' || typeof endTime !== 'number' ||
                !Number.isSafeInteger(startTime) || !Number.isSafeInteger(endTime) ||
                startTime < 0 || endTime < startTime || endTime > Date.UTC(9999, 11, 31) ||
                (duration !== undefined && duration !== endTime - startTime)) {
                throw new Error('Hay un temporizador sin cerrar o un tiempo inválido; no se importó nada.');
            }
            return { start:new Date(startTime).toISOString(), end:new Date(endTime).toISOString() };
        });
        byId.set(id, { sourceId:id, sourceParent:row.parentId || null, title, description, status,
            createdAt, dueDate, totalTimeSpent, estimation, responsible, timeEntries });
    }
    const ordered: ImportTask[] = [];
    const complete = new Set<string>();
    for (const task of byId.values()) {
        const trail = new Map<string, ImportTask>();
        let current: ImportTask | undefined = task;
        while (current && !complete.has(current.sourceId)) {
            if (trail.has(current.sourceId)) throw new Error('Se detectó un ciclo entre tareas y subtareas.');
            trail.set(current.sourceId, current);
            const parent: string | null = current.sourceParent;
            current = parent ? byId.get(parent) : undefined;
            if (parent && !current) throw new Error('Falta una tarea padre. Exporta el tablero sin filtros e inténtalo otra vez.');
        }
        for (const next of [...trail.values()].reverse()) {
            complete.add(next.sourceId);
            ordered.push(next);
        }
    }
    return ordered;
}

export async function taskCsvImportFromFile(file: Pick<File,'size'|'text'>) {
    if (file.size > MAX_BYTES) throw new Error('El CSV supera 1 MB.');
    const tasks = parseTaskCsvImport(await file.text());
    // Derive a stable receipt from the validated, canonical plan, not the filename.
    // Same file retries return the original transaction's receipt rather than adding duplicates.
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(tasks))));
    const key = Array.from(digest.slice(0,16),byte=>byte.toString(16).padStart(2,'0')).join('');
    const importKey = [key.slice(0,8),key.slice(8,12),key.slice(12,16),key.slice(16,20),key.slice(20)].join('-');
    return { tasks, importKey };
}
