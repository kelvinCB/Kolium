import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Preview, type PreviewApi } from './Preview';
import type { PreviewUser } from './client';

describe('production session restoration', () => {
    function start() {
        let resolve!: (user: PreviewUser | null) => void;
        let reject!: (error: Error) => void;
        const getUser = vi.fn(() => new Promise<PreviewUser | null>((yes,no) => { resolve = yes; reject = no; }));
        const api = { getUser, list: vi.fn().mockResolvedValue([]), profile: { load: vi.fn().mockResolvedValue(null) } } as unknown as PreviewApi;
        render(<Preview api={api} board={() => <div>Tablero de control</div>} productionLogin/>);
        return { resolve, reject, api };
    }
    it('never shows the login form before an existing session resolves', async () => {
        const fixture = start();
        expect(screen.getByText('Comprobando la sesión…')).toBeInTheDocument();
        expect(screen.queryByTestId('email-input')).not.toBeInTheDocument();
        expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
        expect(fixture.api.list).not.toHaveBeenCalled();
        await act(async () => fixture.resolve({ id: 'test-owner', email: 'test@example.invalid' }));
        expect(await screen.findByText('Tablero de control')).toBeVisible();
        expect(screen.queryByText('Comprobando la sesión…')).not.toBeInTheDocument();
        expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    });
    it('shows the form when there is no session', async () => {
        const fixture = start();
        await act(async () => fixture.resolve(null));
        expect(await screen.findByRole('textbox')).toBeVisible();
        expect(screen.queryByText('Comprobando la sesión…')).not.toBeInTheDocument();
        expect(fixture.api.list).not.toHaveBeenCalled();
    });
    it('reveals the login and error when checking the session fails', async () => {
        const fixture = start();
        await act(async () => fixture.reject(new Error('No se pudo verificar la sesión')));
        expect(await screen.findByRole('textbox')).toBeVisible();
        expect(await screen.findByText('No se pudo verificar la sesión')).toBeVisible();
        expect(screen.queryByText('Tablero de control')).not.toBeInTheDocument();
    });
});
