import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import i18n from '../../i18n';
import {ProductionRegister} from '../../amplify-preview/ProductionRegister';

vi.unmock('react-i18next');

describe('Kolium Amplify registration route',()=>{
    beforeEach(async()=>{await i18n.changeLanguage('es');});
    it('uses the original branding and offers only enabled providers',async()=>{
        const begin=vi.fn().mockRejectedValue(new Error('Entra primero con tu contraseña.'));
        render(<ProductionRegister providers={['github']} begin={begin}/>);
        expect(screen.getByRole('heading',{name:'Crea tu cuenta'})).toBeInTheDocument();
        expect(screen.getByText('El registro con correo y contraseña es solo por invitación.')).toBeInTheDocument();
        expect(screen.queryByTestId('google-login')).not.toBeInTheDocument();
        expect(screen.queryByTestId('password-input')).not.toBeInTheDocument();
        expect(screen.getByTestId('signin-link')).toHaveAttribute('href','/login');
        expect(begin).not.toHaveBeenCalled();
        fireEvent.click(screen.getByTestId('github-login'));
        await waitFor(()=>expect(begin).toHaveBeenCalledWith('github'));
        expect(await screen.findByRole('alert')).toHaveTextContent('Entra primero con tu contraseña');
    });
    it('does not show a provider or password registration form if providers are disabled',()=>{
        render(<ProductionRegister providers={[]} begin={vi.fn()}/>);
        expect(screen.queryByTestId('google-login')).not.toBeInTheDocument();
        expect(screen.queryByTestId('github-login')).not.toBeInTheDocument();
        expect(screen.queryByTestId('password-input')).not.toBeInTheDocument();
    });
});
