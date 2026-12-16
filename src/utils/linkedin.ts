/** Accept an optional personal LinkedIn profile, not arbitrary external links. */
export function normalizeLinkedInProfile(value: string): string | null {
    const input = value.trim();
    if (!input) return null;
    const match = /^(?:https?:\/\/)?(?:(?:www|[a-z]{2})\.)?linkedin\.com\/in\/([a-z0-9][a-z0-9._-]{0,199})\/?(?:[?#][^\s]*)?$/i.exec(input);
    if (!match) throw new Error('Ingresa un enlace de perfil de LinkedIn, por ejemplo https://www.linkedin.com/in/your-name.');
    return `https://www.linkedin.com/in/${match[1]}`;
}
