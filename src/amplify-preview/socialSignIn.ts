export type KoliumSocialProvider = 'google' | 'github';

export function isKoliumSocialProvider(value: unknown): value is KoliumSocialProvider {
    return value === 'google' || value === 'github';
}

export function existingAccountGuidance(code: string | null | undefined): string {
    return code?.toLowerCase() === 'account_not_linked'
        ? 'Ya existe una cuenta para ese correo. Entra primero con tu correo y contraseña.'
        : '';
}

const authorizationEndpoints: Record<KoliumSocialProvider, [origin: string, path: string]> = {
    google: ['https://accounts.google.com', '/o/oauth2/v2/auth'],
    github: ['https://github.com', '/login/oauth/authorize'],
};

export function koliumSocialAuthorizationUrl(provider: KoliumSocialProvider, value: string): string {
    const expected = authorizationEndpoints[provider];
    let url: URL | undefined;
    try { url = new URL(value); } catch { /* Only a valid, absolute provider URL may be opened. */ }
    if (!url || !expected || url.origin !== expected[0] || url.pathname !== expected[1] || url.username || url.password || url.hash) {
        throw new Error('El proveedor devolvió una dirección de acceso no válida.');
    }
    return url.href;
}
