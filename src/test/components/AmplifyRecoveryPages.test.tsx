import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createClient } from '@aws-amplifygen3/backend-client-js';
import i18n from '../../i18n';
import { createPreviewApi } from '../../amplify-preview/client';
import { PasswordRecoveryPage } from '../../amplify-preview/PasswordRecoveryPage';
import { recoveryRouteFromURL } from '../../amplify-preview/recoveryLocation';

vi.unmock('react-i18next');
vi.mock('@aws-amplifygen3/backend-client-js', () => ({ createClient: vi.fn() }));

const recovery = () => ({ request: vi.fn().mockResolvedValue(undefined), reset: vi.fn().mockResolvedValue(undefined) });
const password = 'Example-password-3';
const token = 'mock-recovery-token';

describe('Amplify recovery pages', () => {
    beforeEach(async () => { await i18n.changeLanguage('es'); });

    it('renders the standalone forgot page and requests a canonical reset link in the selected language', async () => {
        const api = recovery();
        render(<PasswordRecoveryPage api={api} route={{page:'forgot'}} />);
        expect(screen.getByTestId('login-illustration')).toBeInTheDocument();
        expect(screen.getByTestId('back-to-login')).toHaveAttribute('href', '/login');
        fireEvent.change(screen.getByTestId('email-input'), {target:{value:'owner@example.invalid'}});
        fireEvent.click(screen.getByTestId('reset-password-button'));
        await waitFor(() => expect(api.request).toHaveBeenCalledWith('owner@example.invalid', window.location.origin+'/reset-password','es'));
        expect(await screen.findByRole('heading',{name:'Revisa tu correo'})).toBeInTheDocument();
    });

    it('requires two matching passwords and allows independent password visibility', async () => {
        const api = recovery();
        render(<PasswordRecoveryPage api={api} route={{page:'reset', token}} />);
        const first = screen.getByTestId('password-input');
        const confirmation = screen.getByTestId('confirm-password-input');
        expect(first).toHaveAttribute('minlength','12');
        fireEvent.click(screen.getByRole('button',{name:'Mostrar contraseña: Nueva contraseña'}));
        expect(first).toHaveAttribute('type','text');
        expect(confirmation).toHaveAttribute('type','password');
        fireEvent.change(first,{target:{value:password}});
        fireEvent.change(confirmation,{target:{value:'Mismatch-password-8'}});
        fireEvent.click(screen.getByTestId('update-password-button'));
        expect(screen.getByRole('alert')).toHaveTextContent('Las contraseñas no coinciden');
        expect(api.reset).not.toHaveBeenCalled();
        fireEvent.change(confirmation,{target:{value:password}});
        fireEvent.click(screen.getByTestId('update-password-button'));
        await waitFor(() => expect(api.reset).toHaveBeenCalledWith(token,password));
        expect(await screen.findByRole('heading',{name:'Contraseña actualizada'})).toBeInTheDocument();
    });

    it('does not attempt reset if the token is missing', () => {
        const api = recovery();
        render(<PasswordRecoveryPage api={api} route={{page:'reset', token:''}} />);
        expect(screen.getByRole('link',{name:'Solicitar un enlace nuevo'})).toHaveAttribute('href','/forgot-password');
        expect(screen.queryByTestId('update-password-button')).not.toBeInTheDocument();
        expect(api.reset).not.toHaveBeenCalled();
    });

    it('does not show provider errors that might contain secrets', async () => {
        const api = recovery();
        api.reset.mockRejectedValue(new Error('do-not-expose-mock'));
        render(<PasswordRecoveryPage api={api} route={{page:'reset', token}} />);
        fireEvent.change(screen.getByTestId('password-input'),{target:{value:password}});
        fireEvent.change(screen.getByTestId('confirm-password-input'),{target:{value:password}});
        fireEvent.click(screen.getByTestId('update-password-button'));
        expect(await screen.findByRole('alert')).not.toHaveTextContent('do-not-expose-mock');
    });

    it('accepts canonical or legacy root Amplify reset URLs and removes the password token', () => {
        for (const path of ['/', '/reset-password']) {
            expect(recoveryRouteFromURL(new URL(path+'?token='+token+'&language=es','https://fixture.example.invalid')))
                .toEqual({page:'reset', token, cleanPath:'/reset-password?language=es'});
        }
        expect(recoveryRouteFromURL(new URL('https://fixture.example.invalid/?amplifygen3_code=mock')))
            .toBeUndefined();
        expect(recoveryRouteFromURL(new URL('https://fixture.example.invalid/?profile=connections')))
            .toBeUndefined();
        expect(recoveryRouteFromURL(new URL('https://fixture.example.invalid/reset-password?token=first&token=other')))
            .toEqual({page:'reset',token:'',cleanPath:'/reset-password'});
    });

    it('uses a localized standalone SDK for recovery without changing the normal login client', async () => {
        const original = vi.fn();
        const localized = vi.fn().mockResolvedValue({error:null});
        vi.mocked(createClient).mockReturnValueOnce({auth:{requestPasswordReset:original}} as never)
            .mockReturnValueOnce({auth:{requestPasswordReset:localized}} as never);
        const preview = createPreviewApi('https://fixture.example.invalid','fixture-key');
        await preview.recovery.request('owner@example.invalid','https://fixture.example.invalid/reset-password','es');
        expect(createClient).toHaveBeenLastCalledWith('https://fixture.example.invalid','fixture-key',{auth:{locale:'es',sessionStore:'memory'}});
        expect(localized).toHaveBeenCalledWith({email:'owner@example.invalid',redirectTo:'https://fixture.example.invalid/reset-password'});
        expect(original).not.toHaveBeenCalled();
    });

    it('falls back once when the backend explicitly rejects the locale before sending', async () => {
        const original=vi.fn().mockResolvedValue({error:null});
        const localized=vi.fn().mockResolvedValue({error:{code:'UNSUPPORTED_LOCALE'}});
        vi.mocked(createClient).mockReturnValueOnce({auth:{requestPasswordReset:original}} as never)
            .mockReturnValueOnce({auth:{requestPasswordReset:localized}} as never);
        const preview=createPreviewApi('https://fixture.example.invalid','fixture-key');
        await preview.recovery.request('owner@example.invalid','https://fixture.example.invalid/reset-password','es');
        expect(localized).toHaveBeenCalledTimes(1);
        expect(original).toHaveBeenCalledTimes(1);
    });
});
