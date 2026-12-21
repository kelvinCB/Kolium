const safeCodePattern = /^[A-Z0-9_]{1,80}$/;

export function emailSignUpErrorMessage(error: unknown, missingUser = false): string {
    const code = typeof error === 'object' && error !== null && 'code' in error
        ? (error as { code?: unknown }).code
        : undefined;

    if (code === 'PASSWORD_TOO_SHORT') return 'La contraseña debe tener al menos 12 caracteres.';
    if (code === 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL') return 'No se pudo crear la cuenta. Si ya te registraste, inicia sesión o recupera la contraseña.';
    if (code === 'EMAIL_PASSWORD_SIGN_UP_DISABLED') return 'El registro con correo y contraseña aún no está habilitado en este entorno.';

    const diagnosticCode = typeof code === 'string' && safeCodePattern.test(code)
        ? code
        : missingUser ? 'NO_USER_RETURNED' : 'UNRECOGNIZED_AUTH_ERROR';
    return `No se pudo crear la cuenta. Revisa los datos e inténtalo de nuevo. Código: ${diagnosticCode}.`;
}
