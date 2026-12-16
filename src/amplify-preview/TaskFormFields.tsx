import { estimationOptions, taskDateInputValue } from './taskFormDetails';
import type { Task } from '../types/Task';

export function TaskFormFields({ task, disabled }: {
    task?: Pick<Task, 'dueDate' | 'estimation' | 'responsible'>;
    disabled: boolean;
}) {
    return <fieldset disabled={disabled} className="grid gap-3 sm:grid-cols-3">
        <label className="block">Fecha límite
            <input name="dueDate" type="date" className="block w-full rounded border p-2"
                defaultValue={taskDateInputValue(task?.dueDate)} />
        </label>
        <label className="block">Estimación (puntos)
            <select name="estimation" className="block w-full rounded border p-2"
                defaultValue={task ? task.estimation ?? '' : 1}>
                <option value="">Sin estimación</option>
                {estimationOptions.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
        </label>
        <label className="block">Responsable
            <input name="responsible" type="text" className="block w-full rounded border p-2"
                defaultValue={task?.responsible ?? ''} maxLength={160} />
        </label>
    </fieldset>;
}
