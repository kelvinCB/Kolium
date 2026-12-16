import { expect, it } from 'vitest';
import Papa from 'papaparse';
import { parseTaskCsvImport } from './taskCsvImport';

const row = { id:'x-1', title:'Tarea ficticia', description:'dos\nlíneas', status:'Open',
    createdAt:'2020-01-01T00:00:00.000Z', dueDate:'2020-01-03T00:00:00.000Z',
    parentId:'', childIds:'', totalTimeSpent:'1', timeEntries:'[{"startTime":100,"endTime":101,"duration":1}]' };
const parse = (...rows: typeof row[]) => parseTaskCsvImport(Papa.unparse(rows));
it('accepts original format and topologically orders the hierarchy, never carrying user identifiers', () => {
    const data = parse({...row,id:'child',parentId:'x-1'},row);
    expect(data.map(t=>t.sourceId)).toEqual(['x-1','child']);
    expect(data[0].dueDate).toBe('2020-01-03');
    expect(data[1].sourceParent).toBe('x-1');
    expect(data[0].timeEntries[0].end).toBe('1970-01-01T00:00:00.101Z');
    expect(data[0]).not.toHaveProperty('user_id');
});
it('rejects unknown ownership columns, duplicate identifiers and missing parents', () => {
    expect(() => parse({...row,user_id:'somebody-else'} as typeof row)).toThrow();
    expect(() => parse(row,row)).toThrow();
    expect(() => parse({...row,parentId:'missing'})).toThrow(/padre/);
});
it('rejects cycles, malformed timestamps and unclosed timer entries', () => {
    expect(() => parse({...row,parentId:'x-1'})).toThrow(/ciclo/);
    expect(() => parse({...row,createdAt:'2020-02-31T00:00:00.000Z'})).toThrow();
    expect(() => parse({...row,timeEntries:'[{"startTime":100}]'})).toThrow();
});
