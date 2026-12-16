export type RecoveryRoute =
    | { page: 'forgot' }
    | { page: 'reset'; token: string; cleanPath?: string };

export function recoveryRouteFromURL(landing: URL): RecoveryRoute | undefined {
    const path = landing.pathname.replace(/\/+$/, '') || '/';
    if (path === '/forgot-password') return { page: 'forgot' };
    if (path !== '/reset-password' && (path !== '/' || !landing.searchParams.has('token'))) return;
    const clean = new URL(landing);
    const tokens = clean.searchParams.getAll('token');
    const token = tokens.length === 1 && /^[!-~]{1,2048}$/.test(tokens[0]) ? tokens[0] : '';
    clean.searchParams.delete('token');
    clean.pathname = '/reset-password';
    return { page: 'reset', token,
        cleanPath: (tokens.length || path === '/') ? clean.pathname + clean.search + clean.hash : undefined };
}
