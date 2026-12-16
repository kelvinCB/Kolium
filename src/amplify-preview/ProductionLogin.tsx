import { useEffect, useState, type FormEvent } from 'react';
import { UserRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PasswordInput } from '../components/PasswordInput';
import { AuthFrame } from './AuthFrame';
import { SocialAuthButtons } from './SocialAuthButtons';
import type { KoliumSocialProvider } from './socialSignIn';

type Props = {
    login: (event: FormEvent<HTMLFormElement>) => void;
    startSocial: (provider: KoliumSocialProvider) => void;
    socialProviders: readonly KoliumSocialProvider[];
    loading: boolean;
    message: string;
    accountLinkingEnabled?: boolean;
};

const fieldStyle = 'appearance-none block w-full rounded-md border border-gray-300 bg-white py-2.5 text-gray-900 placeholder-gray-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white sm:text-sm';

export function ProductionLogin({ login, startSocial, socialProviders, loading, message, accountLinkingEnabled }: Props) {
    const { t, i18n } = useTranslation();
    const [password, setPassword] = useState('');
    useEffect(() => {
        document.title = t('auth.login') + ' | Kolium';
    }, [t]);
    return <AuthFrame withLanguageToggle>
        <h1 className="text-center text-2xl font-bold text-gray-900 dark:text-white">{t('auth.login_title')}</h1>
        {message && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{message}</p>}
        {!!socialProviders.length && <div role="group" aria-label={t('auth.or_continue')} className="space-y-4">
            <SocialAuthButtons providers={socialProviders} action={startSocial} disabled={loading} />
            {accountLinkingEnabled && <p className="text-sm text-gray-600 dark:text-gray-300">
                {i18n.language?.startsWith('en')
                    ? 'Already have a Kolium account? Sign in with your password first, then link Google or GitHub in your profile.'
                    : '¿Ya tienes una cuenta? Entra primero con tu contraseña y vincula Google o GitHub en tu perfil.'}
            </p>}
            <div className="flex items-center gap-4 text-sm text-gray-600 dark:text-gray-300">
                <span className="h-px flex-1 bg-gray-300" />{t('auth.or')}<span className="h-px flex-1 bg-gray-300" />
            </div>
        </div>}
        <form className="space-y-4" onSubmit={login} data-testid="auth-form">
            <label className="sr-only" htmlFor="kolium-email">{t('auth.email')}</label>
            <div className="relative">
                <UserRound aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-500" />
                <input id="kolium-email" name="email" type="email" autoComplete="username" required
                    placeholder={t('auth.email')} className={fieldStyle + ' pl-10 pr-3'} data-testid="email-input" />
            </div>
            <label className="sr-only" htmlFor="kolium-password">{t('auth.password')}</label>
            <PasswordInput id="kolium-password" name="password" value={password}
                onChange={event => setPassword(event.target.value)} placeholder={t('auth.password')} required
                className="bg-white dark:border-gray-600 dark:bg-gray-800 dark:text-white" />
            <button type="submit" disabled={loading} data-testid="login-button"
                className="w-full rounded-md bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:opacity-50">
                {loading ? t('common.loading') : t('auth.login')}
            </button>
        </form>
        <div className="text-right">
            <a href="/forgot-password" data-testid="forgot-password-link"
                className="text-sm text-indigo-700 hover:text-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-indigo-300">
                {t('auth.forgot_password')}
            </a>
        </div>
        <p className="text-center text-sm text-gray-600 dark:text-gray-300">
            {t('auth.no_account')}{' '}
            <a href="/register" data-testid="signup-link" className="font-semibold text-indigo-700 focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-indigo-300">
                {t('auth.sign_up')} →
            </a>
        </p>
    </AuthFrame>;
}
