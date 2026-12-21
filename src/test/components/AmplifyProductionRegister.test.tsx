import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import type {ReactNode} from 'react';
import i18n from '../../i18n';
import {ProductionRegister} from '../../amplify-preview/ProductionRegister';

vi.unmock('react-i18next');
vi.mock('../../contexts/ThemeContext',()=>({ThemeProvider:({children}:{children:ReactNode})=>children,useTheme:()=>({theme:'light',setTheme:vi.fn()})}));

describe('Kolium Amplify registration route',()=>{
    beforeEach(async()=>{await i18n.changeLanguage('es');});
    it('offers password registration and only enabled social providers',async()=>{
        const begin=vi.fn().mockRejectedValue(new Error('Entra primero con tu contraseña.'));
        const register=vi.fn().mockResolvedValue({user:{id:'test-user'},signedIn:false});
        render(<ProductionRegister providers={['github']} begin={begin} register={register}/>);
        expect(screen.getByRole('heading',{name:'Crea tu cuenta'})).toBeInTheDocument();
        expect(screen.queryByTestId('google-login')).not.toBeInTheDocument();
        expect(screen.getByTestId('register-email-input')).toBeInTheDocument();
        expect(screen.getByTestId('password-input')).toBeInTheDocument();
        expect(screen.getByTestId('signin-link')).toHaveAttribute('href','/login');
        expect(begin).not.toHaveBeenCalled();
        fireEvent.change(screen.getByTestId('register-email-input'),{target:{value:'pilot@example.test'}});
        fireEvent.change(screen.getByTestId('password-input'),{target:{value:'TwelveChars!22'}});
        fireEvent.click(screen.getByTestId('register-button'));
        await waitFor(()=>expect(register).toHaveBeenCalledWith('pilot@example.test','TwelveChars!22'));
        expect(await screen.findByRole('status')).toHaveTextContent('Revisa tu correo para confirmar');
        fireEvent.click(screen.getByTestId('github-login'));
        await waitFor(()=>expect(begin).toHaveBeenCalledWith('github'));
        expect(await screen.findByRole('alert')).toHaveTextContent('Entra primero con tu contraseña');
    });
    it('treats a successful unverified signup without a user session as pending verification',async()=>{
        const register=vi.fn().mockResolvedValue({user:null,signedIn:false});
        render(<ProductionRegister providers={[]} begin={vi.fn()} register={register}/>);
        fireEvent.change(screen.getByTestId('register-email-input'),{target:{value:'pilot@example.test'}});
        fireEvent.change(screen.getByTestId('password-input'),{target:{value:'TwelveChars!22'}});
        fireEvent.click(screen.getByTestId('register-button'));
        expect(await screen.findByRole('status')).toHaveTextContent('Revisa tu correo para confirmar');
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('keeps password registration available when social providers are disabled',()=>{
        render(<ProductionRegister providers={[]} begin={vi.fn()} register={vi.fn()}/>);
        expect(screen.queryByTestId('google-login')).not.toBeInTheDocument();
        expect(screen.queryByTestId('github-login')).not.toBeInTheDocument();
        expect(screen.getByTestId('register-email-input')).toBeInTheDocument();
        expect(screen.getByTestId('password-input')).toBeInTheDocument();
    });
});
