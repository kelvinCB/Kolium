import { useEffect, useState } from 'react';
import type { KoliumSocialProvider } from './socialSignIn';

const names = { google: 'Google', github: 'GitHub' } as const;

export type ConnectedAccountsProps = {
    providers: readonly KoliumSocialProvider[];
    list: () => Promise<KoliumSocialProvider[]>;
    begin: (provider: KoliumSocialProvider) => Promise<string>;
    initialError?: string;
};

export function ConnectedAccounts({ providers, list, begin, initialError = '' }: ConnectedAccountsProps) {
    const [linked, setLinked] = useState<KoliumSocialProvider[] | null>(null);
    const [pending, setPending] = useState<KoliumSocialProvider | null>(null);
    const [error, setError] = useState(initialError);
    useEffect(() => {
        let active = true;
        void list().then((found) => {
            if (active) setLinked(found);
        }, () => {
            if (active) setError('No se pudieron verificar las cuentas vinculadas. Cierra y vuelve a abrir el perfil.');
        });
        return () => { active = false; };
    }, [list]);

    async function link(provider: KoliumSocialProvider) {
        if (pending || !linked || linked.includes(provider) || !providers.includes(provider)) return;
        setPending(provider);
        setError('');
        try { window.location.assign(await begin(provider)); }
        catch (e) {
            setError(e instanceof Error ? e.message : 'No se pudo vincular la cuenta.');
            setPending(null);
        }
    }

    return <section aria-label="Cuentas vinculadas" className="mt-4 space-y-3 border-t border-gray-200 pt-4 dark:border-gray-700">
        <h3 className="font-semibold">Cuentas vinculadas</h3>
        <p className="text-sm">Vincula el mismo correo con el que entraste a Kolium. Podrás usar ese proveedor para volver a esta cuenta.</p>
        {error && <p role="alert">{error}</p>}
        {!linked && !error && <p role="status">Comprobando cuentas vinculadas…</p>}
        {providers.map(provider => {
            const label = names[provider];
            return <div key={provider}>{linked?.includes(provider)
                ? <p>{label}: vinculada</p>
                : <button type="button" disabled={!!pending || !linked}
                    className="rounded border px-3 py-2 focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50"
                    onClick={() => void link(provider)}>{pending === provider ? 'Abriendo ' + label + '…' : 'Vincular ' + label}</button>}
            </div>;
        })}
    </section>;
}
