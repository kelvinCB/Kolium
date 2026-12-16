import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createClient } from '@aws-amplifygen3/backend-client-js';
import { describe, expect, it, vi } from 'vitest';
import { Preview, type PreviewApi } from '../../amplify-preview/Preview';
import { createPreviewApi } from '../../amplify-preview/client';

vi.mock('@aws-amplifygen3/backend-client-js', () => ({ createClient: vi.fn() }));

const owner = {id: 'owner-fixture', email: 'owner@example.invalid'};
const goodUrls = {google:'https://accounts.google.com/o/oauth2/v2/auth?state=fixture',
    github:'https://github.com/login/oauth/authorize?state=fixture'};
function fixture() {
    const linkAccount = vi.fn();
    const listAccounts = vi.fn();
    const social = vi.fn();
    const getSession = vi.fn().mockResolvedValue({data:{session:{user:owner}},error:null});
    vi.mocked(createClient).mockReturnValue({auth:{linkAccount,listAccounts,getSession,signIn:{social}}} as never);
    return { api:createPreviewApi('https://fixture.example.invalid','fixture-key'), linkAccount,listAccounts,getSession,social };
}

describe('Amplify connected account operations', () => {
    it.each(['google','github'] as const)('starts a manual %s link only for the signed-in owner', async provider => {
        const { api, linkAccount } = fixture();
        linkAccount.mockResolvedValue({data:{url:goodUrls[provider]},error:null});
        window.history.replaceState(null,'','/?returnTo=https://evil.example.invalid');
        try {
            await expect(api.beginSocialLink(provider,owner.id)).resolves.toBe(goodUrls[provider]);
            expect(linkAccount).toHaveBeenCalledWith({provider,callbackURL:window.location.origin+'/?profile=connections'});
        } finally {window.history.replaceState(null,'','/');}
    });

    it('refuses an operation if the session switches before consent', async () => {
        const { api, linkAccount, getSession } = fixture();
        linkAccount.mockResolvedValue({data:{url:goodUrls.google},error:null});
        getSession.mockResolvedValueOnce({data:{session:{user:owner}},error:null})
            .mockResolvedValueOnce({data:{session:{user:{id:'other-fixture'}}},error:null});
        await expect(api.beginSocialLink('google',owner.id)).rejects.toThrow('Tu sesión cambió');
    });

    it('rejects a signed-out call before talking to the linking endpoint', async () => {
        const { api, linkAccount, getSession } = fixture();
        getSession.mockResolvedValue({data:{session:null},error:null});
        await expect(api.beginSocialLink('google',owner.id)).rejects.toThrow('Tu sesión cambió');
        expect(linkAccount).not.toHaveBeenCalled();
    });

    it('rejects a consent page not belonging to the selected provider', async () => {
        const { api, linkAccount } = fixture();
        linkAccount.mockResolvedValue({data:{url:'https://accounts.google.com.evil.example/o/oauth2/v2/auth'},error:null});
        await expect(api.beginSocialLink('google',owner.id)).rejects.toThrow('no válida');
    });

    it('reads only supported provider names from the signed-in list', async () => {
        const { api, listAccounts } = fixture();
        listAccounts.mockResolvedValue({data:{accounts:[
            {providerId:'credential',accountId:'not exposed'},{providerId:'google'},
            {providerId:'google'},{providerId:'github'},{providerId:'another-provider'},
        ]},error:null});
        await expect(api.listLinkedProviders(owner.id)).resolves.toEqual(['google','github']);
    });

    it('points an existing email/password user toward password sign in when AWS reports an unlinked account', async () => {
        const { api, social } = fixture();
        social.mockResolvedValue({data:null,error:{code:'account_not_linked'}});
        await expect(api.beginSocialSignIn('google')).rejects.toThrow('Entra primero con tu correo y contraseña');
    });
});

describe('Amplify profile account linking UI', () => {
    function ui(signedIn = true) {
        const listLinkedProviders = vi.fn().mockResolvedValue(['google']);
        const beginSocialLink = vi.fn().mockRejectedValue(new Error('Proveedor no disponible'));
        const api = {
            getUser:vi.fn().mockResolvedValue(signedIn ? owner : null), list:vi.fn().mockResolvedValue([]),
            profile:{load:vi.fn().mockResolvedValue(null)}, listLinkedProviders, beginSocialLink,
        } as unknown as PreviewApi;
        const board: NonNullable<Parameters<typeof Preview>[0]['board']> = (_id, _save, controls) => <div>Tablero ficticio{controls.account}</div>;
        return {api,board,listLinkedProviders,beginSocialLink};
    }

    it('hides linking and avoids reads by default', async () => {
        const data=ui();
        render(<Preview api={data.api} board={data.board} socialProviders={['google','github']} />);
        fireEvent.click(await screen.findByTestId('account-menu-button'));
        fireEvent.click(await screen.findByRole('button',{name:/perfil|account.profile/i}));
        expect(screen.queryByRole('button',{name:'Vincular GitHub'})).not.toBeInTheDocument();
        expect(data.listLinkedProviders).not.toHaveBeenCalled();
    });

    it('requires an authenticated user even if the return URL asks to open the panel', async () => {
        const data=ui(false);
        render(<Preview api={data.api} board={data.board} socialProviders={['google','github']}
            accountLinkingEnabled openConnections />);
        expect(await screen.findByRole('button',{name:'Entrar'})).toBeInTheDocument();
        expect(screen.queryByRole('region',{name:'Cuentas vinculadas'})).not.toBeInTheDocument();
        expect(data.listLinkedProviders).not.toHaveBeenCalled();
    });

    it('checks persisted links after returning and never links without a click', async () => {
        const data=ui();
        render(<Preview api={data.api} board={data.board} socialProviders={['google','github']}
            accountLinkingEnabled openConnections />);
        expect(await screen.findByText('Google: vinculada')).toBeInTheDocument();
        expect(data.listLinkedProviders).toHaveBeenCalledWith(owner.id);
        expect(data.beginSocialLink).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button',{name:'Vincular GitHub'}));
        await waitFor(() => expect(data.beginSocialLink).toHaveBeenCalledWith('github',owner.id));
        expect(await screen.findByText('Proveedor no disponible')).toBeInTheDocument();
        expect(screen.queryByRole('button',{name:/desvincular/i})).not.toBeInTheDocument();
    });
});
