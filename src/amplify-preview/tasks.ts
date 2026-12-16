import type { createClient } from '@aws-amplifygen3/backend-client-js';
import type { Task, TaskStatus } from '../types/Task';
import { TIMER_LIMIT_MS } from './timer';
import { parseTaskCsvImport, TASK_CSV_PORTABLE_MAX_TASKS, type ImportTask } from './taskCsvImport';
import { serializeTasksCsv, type CsvTimeRow } from './taskCsv';
import { taskDetailsColumns, type TaskFormDetails } from './taskFormDetails';

type Backend = ReturnType<typeof createClient>;
export type TaskRow = {
  id: number | string; parent_id: number | string | null; title: string;
  description: string | null; status: TaskStatus; created_at: string;
  due_date: string | null; total_time_ms: number | string; estimation: number | null;
  responsible: string | null;
};
const fields = 'id,parent_id,title,description,status,created_at,due_date,total_time_ms,estimation,responsible';
const statuses = new Set<TaskStatus>(['Open', 'In Progress', 'Review', 'Done']);

function idString(value: number | string) {
  if (typeof value === 'number' && !Number.isSafeInteger(value)) throw new Error('Invalid task ID');
  const text = String(value);
  if (!/^[1-9][0-9]{0,18}$/.test(text) || BigInt(text) > 9223372036854775807n) throw new Error('Invalid task ID');
  return text;
}

export function toKoliumTasks(rows: TaskRow[]): Task[] {
  const tasks = new Map<string, Task>();
  for (const row of rows) {
    const id = idString(row.id);
    const total = Number(row.total_time_ms);
    const createdAt = new Date(row.created_at);
    const dueDate = row.due_date ? new Date(row.due_date + 'T00:00:00') : undefined;
    if (tasks.has(id) || !statuses.has(row.status) || !Number.isSafeInteger(total) || total < 0 ||
        !Number.isFinite(createdAt.getTime()) || (dueDate && !Number.isFinite(dueDate.getTime()))) {
      throw new Error('Invalid task data');
    }
    tasks.set(id, {
      id, title: row.title, description: row.description ?? '', status: row.status, createdAt, dueDate,
      parentId: row.parent_id === null ? undefined : idString(row.parent_id),
      childIds: [], depth: 0, estimation: row.estimation ?? undefined,
      responsible: row.responsible ?? undefined,
      timeTracking: { totalTimeSpent: total, isActive: false, timeEntries: [] },
    });
  }
  const depths = new Map<string, number>();
  for (const task of tasks.values()) {
    const lineage = new Set<string>();
    let cursor: Task | undefined = task;
    while (cursor && !depths.has(cursor.id)) {
      if (lineage.has(cursor.id)) throw new Error('Invalid task hierarchy');
      lineage.add(cursor.id);
      const parentId: string | undefined = cursor.parentId;
      cursor = parentId ? tasks.get(parentId) : undefined;
      if (parentId && !cursor) throw new Error('Incomplete task hierarchy');
    }
    let depth = cursor ? depths.get(cursor.id)! : -1;
    for (const id of Array.from(lineage).reverse()) depths.set(id, ++depth);
    task.depth = depths.get(task.id)!;
    if (task.parentId) tasks.get(task.parentId)!.childIds.push(task.id);
  }
  return Array.from(tasks.values());
}

type TimerRow = { task_id: string|number; start_time: string; end_time: string|null };
export type BoardTimerSummary = Record<string,{startedAt:number|null;totalMs:number}>;
export function summarizeBoardTimers(rows:TimerRow[], summary:BoardTimerSummary={}):BoardTimerSummary {
  for (const row of rows) {
    const id=idString(row.task_id), start=Date.parse(row.start_time);
    const end=row.end_time===null?null:Date.parse(row.end_time);
    if(!Number.isFinite(start)||(end!==null&&(!Number.isFinite(end)||end<start))) continue;
    const entry=summary[id]??={startedAt:null,totalMs:0};
    if(end===null) entry.startedAt=Math.max(entry.startedAt??start,start);
    else entry.totalMs+=Math.min(TIMER_LIMIT_MS,end-start);
  }
  return summary;
}

export type TaskEdit = { title: string; description: string; details?: TaskFormDetails };
export type TaskLocation = { parentId: string | null; status: TaskStatus; };
export type BoardComment = { id: string; content: string; created_at: string };

export function createAmplifyTaskStore(backend: Backend) {
  async function ownerId() {
    const { data, error } = await backend.auth.getSession();
    if (error || !data.session?.user.id) throw new Error('Inicia sesión para usar tus tareas.');
    return data.session.user.id;
  }

  async function assertOwnerUnchanged(owner: string) {
    if (await ownerId() !== owner) throw new Error('Session changed while loading tasks.');
  }

  return {
    async addChild(parentId: string, rawTitle: string): Promise<void> {
      const title = rawTitle.trim();
      if (!title || title.length > 160) throw new Error('Escribe un título de hasta 160 caracteres.');
      const parent = idString(parentId);
      const owner = await ownerId();
      const { data, error } = await backend.from('tasks').insert({title, parent_id:parent, user_id:owner}).select('id').single();
      if (error || !data) throw new Error('No se pudo guardar la subtarea.');
      await assertOwnerUnchanged(owner);
    },
    async move(id: string, changes: Partial<TaskLocation>): Promise<void> {
      const task = idString(id);
      const owner = await ownerId();
      const patch: {status?:TaskStatus; parent_id?:string|null} = {};
      if (changes.status !== undefined) {
        if (!statuses.has(changes.status)) throw new Error('Estado inválido.');
        patch.status=changes.status;
      }
      if (changes.parentId !== undefined) patch.parent_id=changes.parentId===null?null:idString(changes.parentId);
      if (!Object.keys(patch).length) return;
      if (patch.parent_id===task) throw new Error('Una tarea no puede ser su propia subtarea.');
      const {data,error} = await backend.from('tasks').update(patch).eq('id',task).eq('user_id',owner).select('id').single();
      if (error || !data) throw new Error('No se pudo mover la tarea. Revisa la tarea padre y las subtareas sin terminar.');
      await assertOwnerUnchanged(owner);
    },
    async edit(id: string, patch: TaskEdit): Promise<void> {
      const task = idString(id);
      const title = patch.title.trim();
      if (!title || title.length > 160 || patch.description.length > 20000) throw new Error('Revisa el título y la descripción.');
      const owner = await ownerId();
      const { data, error } = await backend.from('tasks')
        .update({ title, description: patch.description, ...(patch.details ? taskDetailsColumns(patch.details) : {}) }).eq('id', task).eq('user_id', owner).select('id').single();
      if (error || !data) throw new Error('No se pudo editar esa tarea.');
      await assertOwnerUnchanged(owner);
    },
    async listComments(id: string): Promise<BoardComment[]> {
      const task = idString(id);
      const owner = await ownerId();
      const { data, error } = await backend.from('task_comments').select('id,content,created_at')
        .eq('task_id', task).eq('user_id', owner).order('created_at', { ascending: false }).range(0, 99);
      if (error || !data) throw new Error('No se pudieron cargar los comentarios.');
      await assertOwnerUnchanged(owner);
      return data as BoardComment[];
    },
    async addComment(id: string, text: string): Promise<void> {
      const task = idString(id);
      const content = text.trim();
      if (!content || content.length > 5000) throw new Error('Escribe un comentario de hasta 5000 caracteres.');
      const owner = await ownerId();
      // RLS checks the author; the composite foreign key checks that the task is theirs too.
      const { data, error } = await backend.from('task_comments')
        .insert({ task_id: task, user_id: owner, content, author_name: 'Usuario de Kolium' }).select('id').single();
      if (error || !data) throw new Error('No se pudo guardar el comentario.');
      await assertOwnerUnchanged(owner);
    },
    async timerSummary():Promise<BoardTimerSummary> {
      const owner=await ownerId();
      const summary:BoardTimerSummary={};
      const pageSize=200;
      for(let offset=0;;offset+=pageSize){
        const {data,error}=await backend.from('time_entries').select('task_id,start_time,end_time')
          .eq('user_id',owner).order('id',{ascending:true}).range(offset,offset+pageSize-1);
        if(error||!data)throw new Error('No se pudieron cargar los temporizadores.');
        summarizeBoardTimers(data as TimerRow[],summary);
        if(data.length<pageSize)break;
      }
      await assertOwnerUnchanged(owner);
      return summary;
    },
    list: () => listTasks(),
    async importCsv(expectedOwner: string, importKey: string, tasks: ImportTask[]): Promise<number> {
      if (await ownerId() !== expectedOwner) throw new Error('La sesión cambió.');
      const { data, error } = await backend.rpc('kolium_import_owned_tasks_csv', {
        p_owner: expectedOwner, p_import_key: importKey, p_tasks: tasks,
      });
      if (error || data !== tasks.length) throw new Error('No se pudo confirmar la importación.');
      await assertOwnerUnchanged(expectedOwner);
      return data;
    },
    async exportCsv(expectedOwner: string, scope: readonly string[] | 'complete'): Promise<string> {
      const owner = await ownerId();
      if (owner !== expectedOwner) throw new Error('La sesión cambió.');
      let ownerTasks: Task[];
      try { ownerTasks = await listTasks(owner); }
      catch (error) {
        if (scope === 'complete' && error instanceof Error &&
            ['Invalid task hierarchy','Incomplete task hierarchy'].includes(error.message)) {
          throw new Error('El tablero tiene una jerarquía incompleta o dañada. No se descargó un respaldo parcial.');
        }
        throw error;
      }
      const visible = scope === 'complete' ? null : new Set(scope);
      const tasks = visible ? ownerTasks.filter(task => visible.has(task.id)) : ownerTasks;
      if (scope === 'complete' && (!tasks.length || tasks.length > TASK_CSV_PORTABLE_MAX_TASKS)) {
        throw new Error('El respaldo para reimportar admite entre 1 y 500 tareas. Puedes exportar un informe sin ese límite.');
      }
      const knownIds = new Set(tasks.map(task => task.id));
      const rows: CsvTimeRow[] = [];
      const pageSize = 100;
      if (knownIds.size) for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await backend.from('time_entries').select('task_id,start_time,end_time')
          .eq('user_id', owner).order('id', { ascending: true }).range(offset, offset + pageSize - 1);
        if (error || !Array.isArray(data)) throw new Error('No se pudo cargar el historial de tiempo.');
        rows.push(...(data as CsvTimeRow[]).filter(row => knownIds.has(String(row.task_id))));
        if (data.length < pageSize) break;
      }
      const csv = serializeTasksCsv(tasks, rows);
      // Only label a file as reimportable after passing the same strict parser.
      if (scope === 'complete') parseTaskCsvImport(csv);
      await assertOwnerUnchanged(owner);
      return csv;
    },
  };

  async function listTasks(expectedOwner?: string): Promise<Task[]> {
      const owner = await ownerId();
      if (expectedOwner && owner !== expectedOwner) throw new Error('La sesión cambió.');
      const result: TaskRow[] = [];
      const pageSize = 100;
      // Pin the owner as well as relying on RLS; a session change cannot mix pages from different accounts.
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await backend.from('tasks').select(fields).eq('user_id', owner)
          .order('id', { ascending: true }).range(offset, offset + pageSize - 1);
        if (error || !data) throw new Error('Could not load tasks.');
        result.push(...data as TaskRow[]);
        if (data.length < pageSize) break;
      }
      await assertOwnerUnchanged(owner);
      return toKoliumTasks(result);
  }
}
