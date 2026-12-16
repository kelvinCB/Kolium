import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { TaskCsvImportDialog } from '../../amplify-preview/TaskCsvImportDialog';
import { taskCsvImportFromFile } from '../../amplify-preview/taskCsvImport';

vi.mock('../../amplify-preview/taskCsvImport', () => ({ taskCsvImportFromFile:vi.fn() }));

it('stages a local CSV without writing; requires explicit confirmation', async () => {
    const submit = vi.fn(async () => 1);
    const prepared = { tasks:[{title:'Ficticia'}] as unknown as Awaited<ReturnType<typeof taskCsvImportFromFile>>['tasks'], importKey:'receipt' };
    vi.mocked(taskCsvImportFromFile).mockResolvedValueOnce(prepared);
    render(<TaskCsvImportDialog close={vi.fn()} submit={submit}/>);
    fireEvent.change(screen.getByLabelText('Archivo CSV de Kolium'),{target:{files:[new File(['fixture'],'ficticia.csv')]}});
    expect(await screen.findByText(/listas para importar/i)).toBeInTheDocument();
    expect(submit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'Importar 1 tareas'}));
    expect(await screen.findByText(/importación confirmada/i)).toBeInTheDocument();
    expect(submit).toHaveBeenCalledWith(prepared.tasks, prepared.importKey);
});

it('does not offer confirmation after a parsing error and never calls the write', async () => {
    const submit = vi.fn();
    vi.mocked(taskCsvImportFromFile).mockRejectedValueOnce(new Error('Falta la tarea padre.'));
    render(<TaskCsvImportDialog close={vi.fn()} submit={submit}/>);
    fireEvent.change(screen.getByLabelText('Archivo CSV de Kolium'),{target:{files:[new File(['fixture'],'ficticia.csv')]}});
    expect(await screen.findByRole('alert')).toHaveTextContent('Falta la tarea padre.');
    expect(screen.queryByRole('button',{name:/importar/i})).not.toBeInTheDocument();
    expect(submit).not.toHaveBeenCalled();
});
