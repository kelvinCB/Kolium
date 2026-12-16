export const estimationOptions = [1, 2, 3, 5, 8, 13] as const;

export type TaskFormDetails = {
    dueDate: string;
    estimation: number | null;
    responsible: string;
};

export function taskDateInputValue(date?: Date): string {
    if (!date) return '';
    return [String(date.getFullYear()).padStart(4, '0'), String(date.getMonth() + 1).padStart(2, '0'),
        String(date.getDate()).padStart(2, '0')].join('-');
}

export function taskFormDetails(form: HTMLFormElement): TaskFormDetails {
    const fields = new FormData(form);
    const estimation = String(fields.get('estimation') ?? '');
    return {
        dueDate: String(fields.get('dueDate') ?? ''),
        estimation: estimation === '' ? null : Number(estimation),
        responsible: String(fields.get('responsible') ?? '').trim(),
    };
}

export function taskDetailsColumns(details: TaskFormDetails) {
    const { dueDate, estimation } = details;
    const responsible = details.responsible.trim();
    if (dueDate) {
        const date = new Date(dueDate + 'T00:00:00Z');
        if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(dueDate) || !Number.isFinite(date.getTime()) ||
            date.toISOString().slice(0, 10) !== dueDate) throw new Error('Revisa la fecha límite.');
    }
    if (estimation !== null && !estimationOptions.some(option => option === estimation))
        throw new Error('Revisa la estimación.');
    if (responsible.length > 160) throw new Error('Escribe un responsable de hasta 160 caracteres.');
    return { due_date: dueDate || null, estimation, responsible: responsible || null };
}
