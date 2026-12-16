import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BoardLoading, ParityBoard } from './ParityBoard';

vi.mock('../contexts/ThemeContext', () => ({ useTheme: () => ({ theme: 'light' }) }));
describe('board loading transition', () => {
    it.each([false, true])('shows a themed Kolium shell without exposing controls (dark=%s)', (dark) => {
        render(<BoardLoading dark={dark} production/>);
        expect(screen.getByRole('region', { name: 'Kolium' })).toHaveClass(dark ? 'bg-gray-900' : 'bg-gradient-to-br');
        expect(screen.getByText('Kolium')).toBeVisible();
        expect(screen.getByRole('status')).toHaveClass('sr-only');
        expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });
    it('removes the placeholder as soon as the tasks resolve', async () => {
        let resolve!: (items: []) => void;
        const load = new Promise<[]>((done) => { resolve = done; });
        const api = { listBoardTasks: vi.fn(() => load) } as React.ComponentProps<typeof ParityBoard>['api'];
        render(<ParityBoard api={api} production onTitleSaved={vi.fn()}/>);
        expect(screen.getByText('Cargando el tablero…')).toBeInTheDocument();
        resolve([]);
        await waitFor(() => expect(screen.queryByText('Cargando el tablero…')).not.toBeInTheDocument());
        expect(screen.getByRole('region', {name:'Tablero de Kolium'})).toBeInTheDocument();
    });
    it('preserves the error state if the load fails', async () => {
        const api = { listBoardTasks: vi.fn().mockRejectedValue(new Error('network')) } as React.ComponentProps<typeof ParityBoard>['api'];
        render(<ParityBoard api={api} production onTitleSaved={vi.fn()}/>);
        expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cargar el tablero.');
        expect(screen.queryByText('Cargando el tablero…')).not.toBeInTheDocument();
    });
});
