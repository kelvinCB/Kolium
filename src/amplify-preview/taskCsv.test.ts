import { expect, it, vi } from 'vitest';
import Papa from 'papaparse';
import { parseTaskCsvImport } from './taskCsvImport';
import { createAmplifyTaskStore } from './tasks';
import { serializeTasksCsv, taskCsvFields } from './taskCsv';
import type { Task } from '../types/Task';

const task: Task = { id: '1', title: '  =1+1', description: 'a,"b"\nsonrisa 😊',
    status:'Open', createdAt: new Date('2020-01-01T00:00:00Z'), depth:0, childIds: [],
    timeTracking:{isActive:false,totalTimeSpent:0,timeEntries:[]}, estimation:0 };
const source = { id:'1', parent_id:null as string|null, title:task.title, description:task.description, status:task.status,
    created_at:task.createdAt.toISOString(), due_date:null, estimation:0, responsible:null, total_time_ms:0 };
const time = { task_id:'1', start_time:'2020-01-01T00:00:00Z', end_time:null };

it('serializes a safe original-format CSV with a capped running timer and preserves quoted multiline Unicode', () => {
    const parsed = Papa.parse<Record<string,string>>(serializeTasksCsv([task], [
        time, {...time, task_id:'2', start_time:'invalid'}
    ], +new Date('2020-01-03T00:00:00Z')), {header:true});
    expect(parsed.errors).toEqual([]);
    expect(parsed.meta.fields).toEqual(taskCsvFields);
    expect(parsed.data[0]).toMatchObject({title:"'  =1+1", description:task.description, estimation:'0', totalTimeSpent:'28800000'});
    expect(JSON.parse(parsed.data[0].timeEntries)).toEqual([{startTime:+task.createdAt,endTime:+task.createdAt+28800000,duration:28800000}]);
});

it('emits the header even when the current board filters hide all tasks', () => {
    expect(Papa.parse(serializeTasksCsv([], []), {skipEmptyLines:true}).data).toEqual([taskCsvFields]);
});

function fakeBackend(owners: string[], taskRows = [source,{...source,id:'2',title:'Not in filter'}]) {
    const eq = vi.fn((..._args:unknown[]) => ({order:() => ({range:async () => ({data:[],error:null})})}));
    const backend = {
        auth: {getSession:vi.fn(async () => ({data:{session:{user:{id:owners.shift()}}},error:null}))},
        from: vi.fn((table: string) => ({select:()=>({eq:(...calls:unknown[])=>{
            eq(...calls);
            return { order:()=>({range:async(a:number,b:number)=>({data:table==='tasks' ? taskRows.slice(a,b+1) : [time],error:null})}) };
        }})}))
    };
    return { api: createAmplifyTaskStore(backend as unknown as Parameters<typeof createAmplifyTaskStore>[0]), eq, backend };
}

it('pins both fresh queries to the expected user and excludes tasks the board did not show', async () => {
    const { api, eq } = fakeBackend(['A','A','A','A']);
    const csv = await api.exportCsv('A',['1','999']);
    expect(eq.mock.calls).toEqual([['user_id','A'],['user_id','A']]);
    expect(Papa.parse(csv).data).toHaveLength(2);
    expect(csv).not.toContain('Not in filter');
});

it('fails before any table query when the UI owner is not the current session', async () => {
    const { api, backend } = fakeBackend(['B']);
    await expect(api.exportCsv('A',['1'])).rejects.toThrow();
    expect(backend.from).not.toHaveBeenCalled();
});

it('does not return CSV when the session changes after loading time entries', async () => {
    const { api } = fakeBackend(['A','A','A','B']);
    await expect(api.exportCsv('A',['1'])).rejects.toThrow();
});

it('keeps the filtered report exact and the explicit complete file reimportable', async () => {
    const child = {...source,id:'2',title:'Child',parent_id:'1'};
    const fixture = {...source, estimation:1};
    const filtered = fakeBackend(['A','A','A','A'], [fixture,{...child,estimation:1}]);
    const report = await filtered.api.exportCsv('A',['2']);
    expect(Papa.parse(report).data).toHaveLength(2);
    expect(() => parseTaskCsvImport(report)).toThrow(/padre/);
    const complete = fakeBackend(['A','A','A','A'], [fixture,{...child,estimation:1}]);
    const portable = await complete.api.exportCsv('A','complete');
    expect(parseTaskCsvImport(portable).map(t=>[t.sourceId,t.sourceParent])).toEqual([['1',null],['2','1']]);
    expect(complete.eq.mock.calls).toEqual([['user_id','A'],['user_id','A']]);
});

it('rejects missing parent and states the reason instead of issuing a partial backup', async () => {
    const fixture = fakeBackend(['A','A','A'],[{...source,parent_id:'999'}]);
    await expect(fixture.api.exportCsv('A','complete')).rejects.toThrow(/jerarquía/);
    expect(fixture.backend.from).not.toHaveBeenCalledWith('time_entries');
});

it('rejects too-large portable exports before reading time records', async () => {
    const fixture = fakeBackend(['A','A','A'],Array.from({length:501},(_,i)=>({...source,id:String(i+1)})));
    await expect(fixture.api.exportCsv('A','complete')).rejects.toThrow(/500 tareas/);
    expect(fixture.backend.from).not.toHaveBeenCalledWith('time_entries');
});
