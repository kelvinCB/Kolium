import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { createPreviewApi } from './client';

type Recovery = ReturnType<typeof createPreviewApi>['recovery'];

export function OwnerRecovery({ api, initialToken, integrated = false }: { api: Recovery; initialToken: string; integrated?: boolean }) {
    const { t, i18n } = useTranslation();
    const english = integrated && i18n.language?.startsWith('en');
    const [token, setToken] = useState(initialToken);
    const [open, setOpen] = useState(Boolean(initialToken));
    const [status, setStatus] = useState('');
    const [busy, setBusy] = useState(false);

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (busy) return;
        const form = event.currentTarget;
        const values = new FormData(form);
        setBusy(true);
        setStatus('');
        try {
            if (token) {
                await api.reset(token, String(values.get('password')));
                setToken('');
                setStatus(english ? 'Password saved. You can now sign in.' : 'Contraseña guardada. Ya puedes iniciar sesión.');
            } else {
                await api.request(String(values.get('email')).trim(), window.location.origin + '/');
                setStatus(english ? 'If this email has access, a password link will be sent.' : 'Si el correo tiene acceso, recibirá un enlace para crear la contraseña.');
            }
            form.reset();
        } catch (error) {
            setStatus((error as Error).message);
        } finally {
            setBusy(false);
        }
    }

    const inputStyle = integrated ? 'mt-1 block w-full rounded-md border border-gray-300 bg-white p-2.5 text-gray-900 focus:border-indigo-500 focus:ring-indigo-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white' : 'block border p-2';
    return <section className={integrated ? 'space-y-3 text-sm text-gray-700 dark:text-gray-200' : 'mx-auto max-w-xl space-y-2 px-6 pb-6'}
        aria-label={english ? 'Account recovery' : 'Recuperación de acceso'}>
        {!open ? <div className={integrated ? 'text-right' : undefined}><button type="button" onClick={() => setOpen(true)}
            data-testid="forgot-password-link" className={integrated ? 'text-indigo-700 hover:text-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-indigo-300' : undefined}>
            {integrated ? t('auth.forgot_password') : 'Crear o restablecer mi contraseña'}</button></div> :
            <form onSubmit={submit} className="space-y-2">
                {token ? <label className="block">{english ? 'New password' : 'Contraseña nueva'}
                    <input className={inputStyle} name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
                </label> : <label className="block">{english ? 'Account email' : 'Correo de tu cuenta'}
                    <input className={inputStyle} name="email" type="email" autoComplete="email" required />
                </label>}
                <button type="submit" disabled={busy} className="rounded bg-indigo-700 px-3 py-2 text-white">
                    {token ? (english ? 'Save password' : 'Guardar contraseña') : (english ? 'Send a link' : 'Enviarme un enlace')}
                </button>
            </form>}
        {status && <p role="status">{status}</p>}
    </section>;
}
