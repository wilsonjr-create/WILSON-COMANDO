// Public edition: destinations are explicitly configured at build time, never by an end user.
export function configuredDestination(raw: string | undefined): { url: string | null; host: string } {
  const unavailable = { url: null, host: 'Não configurado' };
  if (!raw || raw.length > 2048 || raw.trim() !== raw || !raw.startsWith('https://') || /[\\\s]/.test(raw)) return unavailable;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password || url.port || url.search || url.hash) return unavailable;
    return { url: url.href, host: url.hostname };
  } catch { return unavailable; }
}

export const EXTERNAL_SYSTEMS = {
  admin: {
    name: 'Portal administrativo',
    title: 'Sistema de gestão administrativa',
    description: 'Acesse o portal administrativo configurado pela unidade escolar.',
    ...configuredDestination(process.env.NEXT_PUBLIC_WC_ADMIN_PORTAL_URL),
    icon: 'file',
  },
  education: {
    name: 'Portal educacional',
    title: 'Sistema de gestão educacional',
    description: 'Acesse o portal educacional configurado pela unidade escolar.',
    ...configuredDestination(process.env.NEXT_PUBLIC_WC_EDUCATION_PORTAL_URL),
    icon: 'book',
  },
} as const;

export type ExternalSystem = keyof typeof EXTERNAL_SYSTEMS;
export const EXTERNAL_ORDER: readonly ExternalSystem[] = ['admin', 'education'];
