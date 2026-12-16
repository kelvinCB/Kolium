import { describe, expect, it } from 'vitest';
import { normalizeLinkedInProfile } from './linkedin';

describe('normalizeLinkedInProfile', () => {
    it('clears the optional field', () => expect(normalizeLinkedInProfile(' ')).toBeNull());
    it.each(['https://www.linkedin.com/in/Kelvin-Name', ' linkedin.com/in/Kelvin-Name/ ', 'https://do.linkedin.com/in/Kelvin-Name/?trk=example#top'])('normalizes %s', (url) =>
        expect(normalizeLinkedInProfile(url)).toBe('https://www.linkedin.com/in/Kelvin-Name'));
    it.each(['https://www.linkedin.com.evil.example/in/kelvin', 'https://evil.example@linkedin.com/in/kelvin', 'https://linkedin.com/company/example', 'javascript:alert(1)', 'https://linkedin.com/in/kelvin/extra'])('rejects %s', (url) =>
        expect(() => normalizeLinkedInProfile(url)).toThrow('Ingresa un enlace de perfil de LinkedIn'));
});
