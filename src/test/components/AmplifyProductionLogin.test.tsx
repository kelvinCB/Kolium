import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../i18n';
import { Preview, type PreviewApi } from '../../amplify-preview/Preview';

vi.unmock('react-i18next');

describe('Kolium branded Amplify production login', () => {
    beforeEach(async () => { await i18n.changeLanguage('es'); });
    function setup() {
        const signIn = vi.fn().mockResolvedValue({ id: 'test-owner', email: 'owner@example.invalid' });
        const api = {
            getUser: vi.fn().mockResolvedValue(null), signIn, list: vi.fn().mockResolvedValue([]),
            beginSocialSignIn: vi.fn().mockRejectedValue(new Error('Proveedor no disponible')),
        } as unknown as PreviewApi;
        render(<Preview api={api} productionLogin socialProviders={['google']} />);
        return { signIn };
    }

    it('renders original branding and calls the Amplify credential login', async () => {
        const { signIn } = setup();
        expect(await screen.findByRole('heading', { name: 'Inicia sesión en tu cuenta' })).toBeInTheDocument();
        expect(screen.getByTestId('app-logo-mobile')).toBeInTheDocument();
        expect(screen.getByTestId('app-logo-desktop')).toBeInTheDocument();
        expect(screen.queryByText(/versión en verificación/i)).not.toBeInTheDocument();
        expect(screen.queryByTestId('github-login')).not.toBeInTheDocument();
        expect(screen.getByTestId('google-login')).toBeInTheDocument();
        fireEvent.change(screen.getByLabelText('Correo Electrónico'), { target: { value: 'owner@example.invalid' } });
        fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'Example-password-1' } });
        await waitFor(() => expect(screen.getByRole('button', { name: 'Iniciar Sesión' })).toBeEnabled());
        fireEvent.click(screen.getByRole('button', { name: 'Iniciar Sesión' }));
        await waitFor(() => expect(signIn).toHaveBeenCalledWith('owner@example.invalid', 'Example-password-1'));
        expect(await screen.findByText('owner@example.invalid')).toBeInTheDocument();
        expect(screen.queryByTestId('forgot-password-link')).not.toBeInTheDocument();
    });

    it('links to the original standalone recovery path', async () => {
        setup();
        expect(await screen.findByTestId('forgot-password-link')).toHaveAttribute('href', '/forgot-password');
    });
});
