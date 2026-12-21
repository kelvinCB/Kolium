import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { UserRound } from 'lucide-react';
import { PasswordInput } from '../components/PasswordInput';
import { AuthFrame } from './AuthFrame';
import { SocialAuthButtons } from './SocialAuthButtons';
import type { KoliumSocialProvider } from './socialSignIn';

const fieldStyle = 'appearance-none block w-full rounded-md border border-gray-300 bg-white py-2.5 text-gray-900 placeholder-gray-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white sm:text-sm';

export function ProductionRegister({ providers, begin, register }: {
    providers: readonly KoliumSocialProvider[];
    begin: (provider: KoliumSocialProvider) => Promise<string>;
    register: (email: string, password: string) => Promise<{ user: { id: string } | null; signedIn: boolean }>;
}) {
    const { t, i18n } = useTranslation();
    const english = i18n.language?.startsWith('en');
    const [pending, setPending] = useState<KoliumSocialProvider | null>(null);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [loading, setLoading] = useState(false);
    const [password, setPassword] = useState('');
    useEffect(() => { document.title = t('auth.register') + ' | Kolium'; }, [t]);

    async function start(provider: KoliumSocialProvider) {
        if (pending || loading || !providers.includes(provider)) return;
        setPending(provider);
        setError('');
        try { window.location.assign(await begin(provider)); }
        catch (e) {
            setError(e instanceof Error ? e.message : t('common.error'));
            setPending(null);
        }
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (loading || pending) return;
        const form = new FormData(event.currentTarget);
        const email = String(form.get('email') ?? '').trim();
        const value = String(form.get('password') ?? '');
        if (value.length < 12) {
            setError(english ? 'Use a password with at least 12 characters.' : 'Usa una contraseña de al menos 12 caracteres.');
            return;
        }
        setLoading(true);
        setError('');
        setNotice('');
        try {
            const result = await register(email, value);
            if (result.signedIn) window.location.assign('/');
            else setNotice(english
                ? 'Check your email to verify your address, then sign in.'
                : 'Revisa tu correo para confirmar la dirección y después inicia sesión.');
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : (english ? 'Account creation failed.' : 'No se pudo crear la cuenta.'));
        } finally {
            setLoading(false);
        }
    }

    return <AuthFrame withLanguageToggle>
        <div className="text-center">
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">{t('auth.create_account_title')}</h1>
            <p className="mt-2 text-gray-600 dark:text-gray-300">{t('auth.join_us')}</p>
        </div>
        {error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {notice && <p role="status" className="rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-900">{notice}</p>}
        {!!providers.length && <div role="group" aria-label={t('auth.or_continue')} className="space-y-4">
            <SocialAuthButtons providers={providers} action={provider => void start(provider)} disabled={!!pending || loading} signup />
            <div className="flex items-center gap-4 text-sm text-gray-600 dark:text-gray-300">
                <span className="h-px flex-1 bg-gray-300" />{t('auth.or')}<span className="h-px flex-1 bg-gray-300" />
            </div>
        </div>}
        <form className="space-y-4" onSubmit={event => void submit(event)} data-testid="register-form">
            <label className="sr-only" htmlFor="kolium-register-email">{t('auth.email')}</label>
            <div className="relative">
                <UserRound aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-500" />
                <input id="kolium-register-email" name="email" type="email" autoComplete="email" required
                    placeholder={t('auth.email')} className={fieldStyle + ' pl-10 pr-3'} data-testid="register-email-input" />
            </div>
            <label className="sr-only" htmlFor="kolium-register-password">{t('auth.password')}</label>
            <PasswordInput id="kolium-register-password" name="password" value={password}
                onChange={event => setPassword(event.target.value)} placeholder={t('auth.password')} required autoComplete="new-password"
                className="bg-white dark:border-gray-600 dark:bg-gray-800 dark:text-white" />
            <button type="submit" disabled={loading || !!pending} data-testid="register-button"
                className="w-full rounded-md bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:opacity-50">
                {loading ? t('common.loading') : t('auth.register')}
            </button>
        </form>
        <p className="text-center text-sm text-gray-600 dark:text-gray-300">
            {t('auth.have_account')}{' '}
            <a href="/login" data-testid="signin-link" className="font-semibold text-indigo-700 focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-indigo-300">
                {t('auth.login')}
            </a>
        </p>
    </AuthFrame>;
}
