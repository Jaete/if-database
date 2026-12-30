// Official community channels. null = not registered yet: the portal keeps the
// button and opens the "ainda não cadastrado" dialog instead of a link.
export const PORTAL_EXTERNAL_LINKS = {
  discord: 'https://discord.gg/ZsKpaWbz3p',
  instagram: null,
  youtube: null,
  x: null,
} as const satisfies Record<string, string | null>;
