import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createClient } from '@aws-amplifygen3/backend-client-js';
import { Preview, type PreviewApi } from '../../amplify-preview/Preview';
import { createPreviewApi } from '../../amplify-preview/client';
import { koliumSocialAuthorizationUrl, type KoliumSocialProvider } from '../../amplify-preview/socialSignIn';

vi.mock('@aws-amplifygen3/backend-client-js', () => ({ createClient: vi.fn() }));

const endpoints = {
    google: 'https://accounts.google.com/o/oauth2/v2/auth',
    github: 'https://github.com/login/oauth/authorize',
};

describe('Kolium social sign-in', () => {
    beforeEach(() => vi.clearAllMocks());

    function setup() {
        const social = vi.fn();
        vi.mocked(createClient).mockReturnValue({
            auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }), signIn: { social } },
        } as never);
        return { social, api: createPreviewApi('https://fixture.example.invalid', 'fixture-public-key') };
    }

    it('keeps password sign-in available and hides both providers by default', async () => {
        const { api, social } = setup();
        render(<Preview api={api} />);
        expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Continuar con Google' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Continuar con GitHub' })).not.toBeInTheDocument();
        expect(social).not.toHaveBeenCalled();
    });

    it('renders only an enabled provider and keeps password login intact on provider errors', async () => {
        const { api, social } = setup();
        social.mockResolvedValue({ data: null, error: new Error('provider unavailable') });
        render(<Preview api={api} socialProviders={['github']} />);
        await screen.findByRole('button', { name: 'Continuar con GitHub' });
        expect(screen.queryByRole('button', { name: 'Continuar con Google' })).not.toBeInTheDocument();
        fireEvent.click(await screen.findByRole('button', { name: 'Continuar con GitHub' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('Puedes entrar con tu correo');
        expect(screen.getByRole('button', { name: 'Entrar' })).toBeEnabled();
    });

    it.each(['google', 'github'] as const)('starts %s on the original current-origin callback route', async provider => {
        const { api, social } = setup();
        const url = endpoints[provider] + '?state=mock';
        social.mockResolvedValue({ data: { url }, error: null });
        window.history.replaceState(null, '', '/?returnTo=https://example.invalid');
        try {
            await expect(api.beginSocialSignIn(provider)).resolves.toBe(url);
            expect(social).toHaveBeenCalledWith({ provider, callbackURL: window.location.origin + '/auth/callback' });
        } finally { window.history.replaceState(null, '', '/'); }
    });

    it('rejects unrecognized providers before calling Amplify', async () => {
        const { api, social } = setup();
        await expect(api.beginSocialSignIn('other' as KoliumSocialProvider)).rejects.toThrow('no permitido');
        expect(social).not.toHaveBeenCalled();
    });

    it.each([
        'https://accounts.google.com.evil.example/o/oauth2/v2/auth',
        'https://accounts.google.com/redirect',
        'http://accounts.google.com/o/oauth2/v2/auth',
        'https://accounts.google.com:111/o/oauth2/v2/auth',
        'https://user:pass@accounts.google.com/o/oauth2/v2/auth',
        'javascript:alert(1)',
        'https://github.com/login/oauth/authorize',
        '/o/oauth2/v2/auth',
    ])('refuses an unexpected OAuth authorization URL', url => {
        expect(() => koliumSocialAuthorizationUrl('google', url)).toThrow('no válida');
    });

    it('keeps both buttons available when both providers are enabled', async () => {
        const { api } = setup();
        const mockApi = api satisfies PreviewApi;
        render(<Preview api={mockApi} socialProviders={['google', 'github']} />);
        expect(await screen.findByRole('button', { name: 'Continuar con Google' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Continuar con GitHub' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Entrar' })).toBeInTheDocument();
    });
});
