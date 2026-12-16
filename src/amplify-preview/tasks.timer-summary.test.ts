import { describe,expect,it } from 'vitest';
import { summarizeBoardTimers } from './tasks';
import { TIMER_LIMIT_MS } from './timer';

describe('board timer summary',()=>{
    it('groups completed time and caps each ended session at eight hours',()=>{
        const past='2026-12-01T00:00:00.000Z';
        const result=summarizeBoardTimers([
            {task_id:'11',start_time:past,end_time:'2026-12-01T12:00:00.000Z'},
            {task_id:11,start_time:past,end_time:'2026-12-01T00:02:00.000Z'},
            {task_id:'12',start_time:past,end_time:null},
            {task_id:'13',start_time:past,end_time:'invalid'},
        ]);
        expect(result).toEqual({
            11:{startedAt:null,totalMs:TIMER_LIMIT_MS+120000},
            12:{startedAt:Date.parse(past),totalMs:0},
        });
    });
    it('merges pages without collapsing adjacent bigint task IDs',()=>{
        const past='2026-12-01T00:00:00.000Z', end='2026-12-01T00:00:01.000Z';
        const first=summarizeBoardTimers([{task_id:'9007199254740993',start_time:past,end_time:end}]);
        expect(summarizeBoardTimers([
            {task_id:'9007199254740993',start_time:past,end_time:end},
            {task_id:'9007199254740994',start_time:past,end_time:null},
        ],first)).toEqual({
            '9007199254740993':{startedAt:null,totalMs:2000},
            '9007199254740994':{startedAt:Date.parse(past),totalMs:0},
        });
    });
});
