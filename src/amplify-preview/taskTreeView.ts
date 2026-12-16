import type { Task } from '../types/Task';
import { buildTaskTree } from '../utils/taskUtils';

// Search results keep their parent path without including unrelated siblings.
export function treeWithContext(all: Task[], matches: Task[]) {
    const byId = new Map(all.map(task => [task.id, task]));
    const visible = new Set(matches.map(task => task.id));
    const parents = new Set<string>();
    for (const task of matches) {
        const seen = new Set([task.id]);
        let parent = task.parentId;
        while (parent && !seen.has(parent) && byId.has(parent)) {
            seen.add(parent);
            visible.add(parent);
            parents.add(parent);
            parent = byId.get(parent)?.parentId;
        }
    }
    return {nodes:buildTaskTree(all.filter(task=>visible.has(task.id))),parents};
}
