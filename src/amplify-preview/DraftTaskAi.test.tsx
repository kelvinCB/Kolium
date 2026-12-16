import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { DraftTaskAi } from './DraftTaskAi';
import type { AiResult } from './client';
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
test('draft suggestions require acceptance and use the current owner',async()=>{
    const ask=vi.fn().mockResolvedValue({kind:'text',suggestion:'suggested'});
    const apply=vi.fn();
    const queue=vi.fn();
    render(<DraftTaskAi owner="owner-a" title="original" description="" ask={ask} apply={apply} queue={queue}/>);
    fireEvent.click(screen.getByText('Generar descripción'));
    await screen.findByText('suggested');
    expect(ask).toHaveBeenCalledWith('draft','description','original',expect.any(AbortSignal),'owner-a');
    expect(apply).not.toHaveBeenCalled();
    expect(queue).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Usar sugerencia'));
    expect(apply).toHaveBeenCalledWith('suggested');
});
test('closing the draft aborts an in-flight result',async()=>{
    let done:(answer:AiResult)=>void=()=>{};
    const ask=vi.fn().mockImplementation(()=>new Promise(resolve=>{done=resolve;}));
    const apply=vi.fn();
    const view=render(<DraftTaskAi owner="owner-a" title="original" description="" ask={ask} apply={apply}/>);
    fireEvent.click(screen.getByText('Generar descripción'));
    const signal=ask.mock.calls[0][3] as AbortSignal;
    view.unmount();
    expect(signal.aborted).toBe(true);
    done({kind:'text',suggestion:'too late'});
    await waitFor(()=>expect(apply).not.toHaveBeenCalled());
});
test('generated image is queued only on explicit click, not uploaded',async()=>{
    const realUrl=URL;
    class MockURL extends realUrl {
        static createObjectURL=vi.fn().mockReturnValue('blob:mock');
        static revokeObjectURL=vi.fn();
    }
    vi.stubGlobal('URL',MockURL);
    const queue=vi.fn().mockResolvedValue(undefined);
    const ask=vi.fn().mockResolvedValue({kind:'image',blob:new Blob(['mock'],{type:'image/png'})});
    render(<DraftTaskAi owner="owner-a" title="original" description="" ask={ask} apply={vi.fn()} queue={queue}/>);
    fireEvent.change(screen.getByLabelText('Describe la imagen'),{target:{value:'a tree'}});
    fireEvent.click(screen.getByText('Generar imagen'));
    await screen.findByAltText('Imagen generada para la tarea');
    expect(queue).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Adjuntar imagen'));
    await screen.findByText('Imagen preparada. Aún no se ha subido.');
    expect(queue).toHaveBeenCalledWith(expect.any(File));
});
