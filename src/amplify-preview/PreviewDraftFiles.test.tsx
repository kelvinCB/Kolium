import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { Preview, type PreviewApi } from './Preview';

test.runIf(Boolean(import.meta.env.KOLIUM_AMPLIFY_MULTI_ATTACHMENTS))('keeps files local until explicit post-create upload and retries only failed files', async () => {
    const owner = {id:'draft-test',email:'test@example.invalid'};
    const add = vi.fn().mockResolvedValue('42');
    const uploadFile = vi.fn().mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('fixture failure')).mockResolvedValueOnce({});
    const api = {getUser: vi.fn().mockResolvedValue(owner),list:vi.fn().mockResolvedValue([]),add,uploadFile,profile:{load:vi.fn().mockResolvedValue(null)}} as unknown as PreviewApi;
    render(<Preview api={api} board={(_revision,_onTitle,controls)=><button onClick={controls.openCreate}>Nueva prueba</button>}/>);
    fireEvent.click(await screen.findByText('Nueva prueba'));
    fireEvent.change(document.getElementById('task-title')!,{target:{value:'Tarea ficticia'}});
    const first = new File(['one'],'primero.txt');
    const second = new File(['two'],'segundo.txt');
    fireEvent.change(screen.getByLabelText('Seleccionar archivos adjuntos'), {target:{files:[first,second]}});
    expect(uploadFile).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('task-form-submit-button'));
    const save = await screen.findByText('Guardar adjuntos');
    expect(add).toHaveBeenCalledTimes(1);
    expect(uploadFile).not.toHaveBeenCalled();
    fireEvent.click(save);
    await screen.findByText(/No se pudieron guardar: segundo.txt/);
    expect(uploadFile.mock.calls).toEqual([['42',first,owner.id],['42',second,owner.id]]);
    fireEvent.click(save);
    await waitFor(()=>expect(screen.queryByText('Guardar adjuntos')).toBeNull());
    expect(uploadFile.mock.calls).toEqual([['42',first,owner.id],['42',second,owner.id],['42',second,owner.id]]);
    expect(add).toHaveBeenCalledTimes(1);
});
