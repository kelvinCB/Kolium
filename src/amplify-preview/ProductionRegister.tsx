import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AuthFrame } from './AuthFrame';
import { SocialAuthButtons } from './SocialAuthButtons';
import type { KoliumSocialProvider } from './socialSignIn';

export function ProductionRegister({ providers, begin }: {
    providers: readonly KoliumSocialProvider[];
    begin: (provider: KoliumSocialProvider) => Promise<string>;
}) {
    const { t, i18n } = useTranslation();
    const english = i18n.language?.startsWith('en');
    const [pending, setPending] = useState<KoliumSocialProvider | null>(null);
    const [error, setError] = useState('');
    useEffect(() => { document.title = t('auth.register') + ' | Kolium'; }, [t]);

    async function start(provider: KoliumSocialProvider) {
        if (pending || !providers.includes(provider)) return;
        setPending(provider);
        setError('');
        try { window.location.assign(await begin(provider)); }
        catch (e) {
            setError(e instanceof Error ? e.message : t('common.error'));
            setPending(null);
        }
    }

    return <AuthFrame withLanguageToggle>
        <div className="text-center">
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">{t('auth.create_account_title')}</h1>
            <p className="mt-2 text-gray-600 dark:text-gray-300">{t('auth.join_us')}</p>
        </div>
        {error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {!!providers.length && <div className="space-y-4">
            <SocialAuthButtons providers={providers} action={provider => void start(provider)} disabled={!!pending} signup />
        </div>}
        <p className="text-center text-sm text-gray-600 dark:text-gray-300">
            {english ? 'Email and password registration is by invitation only.' : 'El registro con correo y contraseña es solo por invitación.'}
        </p>
        <p className="text-center text-sm text-gray-600 dark:text-gray-300">
            {t('auth.have_account')}{' '}
            <a href="/login" data-testid="signin-link" className="font-semibold text-indigo-700 focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-indigo-300">
                {t('auth.login')}
            </a>
        </p>
    </AuthFrame>;
}
