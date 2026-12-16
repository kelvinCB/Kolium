import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, CheckCircle, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AuthFrame } from './AuthFrame';
import type { createPreviewApi } from './client';
import type { RecoveryRoute } from './recoveryLocation';

type Recovery = ReturnType<typeof createPreviewApi>['recovery'];
const min = 12;
const max = 128;
const actionStyle = 'flex w-full items-center justify-center gap-2 rounded-md border border-transparent bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:opacity-50';
const backStyle = 'flex items-center justify-center gap-2 rounded-md text-sm font-medium text-indigo-700 hover:text-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-indigo-300';
const fieldStyle = 'block w-full appearance-none rounded-md border border-gray-300 bg-white py-2.5 pl-10 text-gray-900 placeholder-gray-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white sm:text-sm';
const bodyStyle = 'text-gray-600 dark:text-gray-300';

const labels = {
    es: {
        check: 'Revisa tu correo', checkBody: 'Si ese correo tiene una cuenta, te enviaremos instrucciones para restablecer la contraseña.',
        spam: '¿No llegó el correo? Revisa la carpeta de spam o inténtalo de nuevo.',
        retry: 'Probar con otro correo', sendError: 'No se pudo solicitar el enlace. Inténtalo de nuevo.',
        reset: 'Crea una nueva contraseña', resetBody: 'Escribe tu nueva contraseña a continuación.',
        newPassword: 'Nueva contraseña', confirm: 'Confirma la nueva contraseña',
        length: 'Usa entre 12 y 128 caracteres.', stronger: 'Una contraseña larga y única es más difícil de adivinar.',
        mismatch: 'Las contraseñas no coinciden.', update: 'Actualizar contraseña',
        invalid: 'Enlace no válido o vencido', invalidBody: 'Solicita un enlace nuevo para restablecer tu contraseña.',
        resetError: 'No se pudo actualizar la contraseña. El enlace puede haber vencido.',
        newLink: 'Solicitar un enlace nuevo', success: 'Contraseña actualizada',
        successBody: 'Ya puedes iniciar sesión con tu nueva contraseña.',
        show: 'Mostrar contraseña', hide: 'Ocultar contraseña',
    },
    en: {
        check: 'Check your email', checkBody: 'If the address has an account, we will send password reset instructions.',
        spam: "Didn't receive the email? Check your spam folder or try again.",
        retry: 'Try another email', sendError: 'Could not request the link. Please try again.',
        reset: 'Set new password', resetBody: 'Enter your new password below.',
        newPassword: 'New password', confirm: 'Confirm new password',
        length: 'Use between 12 and 128 characters.', stronger: 'A long, unique password is harder to guess.',
        mismatch: 'Passwords do not match.', update: 'Update password',
        invalid: 'Invalid or expired reset link', invalidBody: 'Request a new link to reset your password.',
        resetError: 'Could not update the password. The link may have expired.',
        newLink: 'Request a new link', success: 'Password updated',
        successBody: 'You can now log in with your new password.',
        show: 'Show password', hide: 'Hide password',
    },
};

function Heading({ title, description, icon }: { title: string; description?: string; icon?: 'mail' | 'check' }) {
    const Icon = icon === 'mail' ? Mail : CheckCircle;
    return <div className="text-center">
        {icon && <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-green-100 dark:bg-green-900">
            <Icon aria-hidden="true" className="h-8 w-8 text-green-600 dark:text-green-400" />
        </div>}
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">{title}</h1>
        {description && <p className={'mt-2 ' + bodyStyle}>{description}</p>}
    </div>;
}

function PasswordField({ id, label, value, onChange, description, invalid, disabled, show, hide }: {
    id: string; label: string; value: string; onChange: (value: string) => void; description?: string;
    invalid?: boolean; disabled?: boolean; show: string; hide: string;
}) {
    const [visible, setVisible] = useState(false);
    const Icon = visible ? EyeOff : Eye;
    return <div>
        <label className="sr-only" htmlFor={id}>{label}</label>
        <div className="relative">
            <Lock aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-500" />
            <input id={id} name={id} data-testid={id === 'password' ? 'password-input' : 'confirm-password-input'}
                type={visible ? 'text' : 'password'} autoComplete="new-password"
                required minLength={min} maxLength={max} placeholder={label} value={value}
                aria-describedby={description} aria-invalid={invalid || undefined}
                disabled={disabled} className={fieldStyle + ' pr-12'} onChange={event => onChange(event.target.value)} />
            <button type="button" aria-label={(visible ? hide : show) + ': ' + label} aria-pressed={visible}
                onClick={() => setVisible(!visible)} disabled={disabled}
                className="absolute inset-y-0 right-0 flex items-center rounded-md px-3 text-gray-500 focus-visible:ring-2 focus-visible:ring-indigo-500">
                <Icon aria-hidden="true" className="h-5 w-5" />
            </button>
        </div>
    </div>;
}

export function PasswordRecoveryPage({ api, route }: { api: Recovery; route: RecoveryRoute }) {
    const { t, i18n } = useTranslation();
    const copy = i18n.language?.startsWith('en') ? labels.en : labels.es;
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirm, setConfirm] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [completed, setCompleted] = useState(false);
    const isReset = route.page === 'reset';
    const title = isReset ? copy.reset : t('auth.reset_password_h1');
    useEffect(() => { document.title = title + ' | Kolium'; }, [title]);

    const back = <a href="/login" data-testid="back-to-login" className={backStyle}>
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />{t('auth.back_to_login')}
    </a>;
    const errorNotice = error && <p data-testid="error-message" role="alert"
        className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>;

    async function send(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        setError('');
        try {
            await api.request(email.trim(), new URL('/reset-password', window.location.origin).href, copy === labels.en ? 'en' : 'es');
            setCompleted(true);
        } catch { setError(copy.sendError); }
        finally { setBusy(false); }
    }

    async function reset(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (busy || route.page !== 'reset' || !route.token || completed) return;
        if (password.length < min || password.length > max) { setError(copy.length); return; }
        if (password !== confirm) { setError(copy.mismatch); return; }
        setError('');
        setBusy(true);
        try {
            await api.reset(route.token, password);
            setPassword('');
            setConfirm('');
            setCompleted(true);
        } catch { setError(copy.resetError); }
        finally { setBusy(false); }
    }

    if (route.page === 'forgot') return <AuthFrame>
        {completed ? <>
            <Heading title={copy.check} description={copy.checkBody} icon="mail" />
            <div className="space-y-4">
                <p className={'text-center text-sm ' + bodyStyle}>{copy.spam}</p>
                <button type="button" className="w-full rounded-md bg-indigo-50 px-4 py-2.5 text-sm font-medium text-indigo-700 hover:bg-indigo-100 focus-visible:ring-2 focus-visible:ring-indigo-500 dark:bg-indigo-900/30 dark:text-indigo-300"
                    onClick={() => { setCompleted(false); setEmail(''); setError(''); }}>{copy.retry}</button>
                {back}
            </div>
        </> : <>
            <Heading title={title} description={t('auth.reset_password_desc')} />
            {errorNotice}
            <form className="space-y-6" onSubmit={send}>
                <label className="sr-only" htmlFor="recovery-email">{t('auth.email')}</label>
                <div className="relative">
                    <Mail aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-500" />
                    <input id="recovery-email" type="email" autoComplete="email" required disabled={busy}
                        placeholder={t('auth.email')} data-testid="email-input" className={fieldStyle + ' pr-3'}
                        value={email} onChange={event => setEmail(event.target.value)} />
                </div>
                <button type="submit" disabled={busy} className={actionStyle} data-testid="reset-password-button">
                    {busy ? t('common.loading') : t('auth.send_reset_link')}
                </button>
            </form>
            {back}
        </>}
    </AuthFrame>;

    if (!route.token) return <AuthFrame>
        <Heading title={copy.invalid} description={copy.invalidBody} />
        <a href="/forgot-password" className={actionStyle}>{copy.newLink}</a>
        {back}
    </AuthFrame>;

    if (completed) return <AuthFrame>
        <Heading title={copy.success} description={copy.successBody} icon="check" />
        <a href="/login" className={actionStyle}>{t('auth.back_to_login')}</a>
    </AuthFrame>;

    return <AuthFrame>
        <Heading title={title} description={copy.resetBody} />
        {errorNotice}
        <form className="space-y-6" onSubmit={reset}>
            <div>
                <PasswordField id="password" label={copy.newPassword} value={password} onChange={setPassword}
                    show={copy.show} hide={copy.hide} description="password-requirements" disabled={busy} />
                <p className={'mt-1 text-xs ' + bodyStyle} id="password-requirements">{copy.length} {copy.stronger}</p>
            </div>
            <PasswordField id="confirmPassword" label={copy.confirm} value={confirm} onChange={setConfirm}
                show={copy.show} hide={copy.hide} invalid={error === copy.mismatch} disabled={busy} />
            <button type="submit" disabled={busy} className={actionStyle} data-testid="update-password-button">
                {busy ? t('common.loading') : copy.update}
            </button>
        </form>
        {error === copy.resetError && <a href="/forgot-password" className={backStyle}>{copy.newLink}</a>}
        {back}
    </AuthFrame>;
}
