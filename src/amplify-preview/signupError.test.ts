import { describe, expect, it } from 'vitest';
import { emailSignUpErrorMessage } from './signupError';

describe('emailSignUpErrorMessage', () => {
    it('keeps known non-sensitive guidance for common signup errors', () => {
        expect(emailSignUpErrorMessage({ code: 'PASSWORD_TOO_SHORT' })).toContain('12 caracteres');
        expect(emailSignUpErrorMessage({ code: 'EMAIL_PASSWORD_SIGN_UP_DISABLED' })).toContain('no está habilitado');
    });

    it('shows only a sanitized diagnostic code for unknown errors', () => {
        expect(emailSignUpErrorMessage({ code: 'AUTH_RATE_LIMITED' })).toContain('Código: AUTH_RATE_LIMITED.');
        expect(emailSignUpErrorMessage({ code: 'email user@example.com' })).toContain('Código: UNRECOGNIZED_AUTH_ERROR.');
        expect(emailSignUpErrorMessage(undefined, true)).toContain('Código: NO_USER_RETURNED.');
    });
});
