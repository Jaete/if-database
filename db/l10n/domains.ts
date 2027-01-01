import { classSlug } from './classes';

/** The 43 canonical domains. */
export const DOMAIN_NAMES = [
  'Ar',
  'Animais',
  'Artífice',
  'Caos',
  'Encanto',
  'Comunidade',
  'Escuridão',
  'Morte',
  'Destruição',
  'Terra',
  'Erosão',
  'Mal',
  'Fogo',
  'Glória',
  'Bem',
  'Cura',
  'Sagrado',
  'Gelo',
  'Conhecimento',
  'Lei',
  'Libertação',
  'Relâmpago',
  'Sorte',
  'Loucura',
  'Magia',
  'Nobreza',
  'Plantas',
  'Proteção',
  'Repouso',
  'Ruínas',
  'Runas',
  'Escamosos',
  'Sombras',
  'Força',
  'Sol',
  'Tempo',
  'Viagem',
  'Trapaça',
  'Pragas',
  'Vazio',
  'Guerra',
  'Água',
  'Clima',
] as const;

export const domainSlug = (name: string): string => classSlug(name);

/**
 * Other names seen in the forum posts and in earlier records, keyed by slug:
 * typos, singular/plural and the renames the narrator approved ("Trevas",
 * "Eletricidade", "Escamados"), plus the headings of the domain catalog
 * ("Sombra", and "Vermes" for what is listed here as "Pragas").
 */
export const DOMAIN_ALIASES: Record<string, string> = {
  reposo: 'repouso',
  animal: 'animais',
  planta: 'plantas',
  runa: 'runas',
  escamados: 'escamosos',
  trevas: 'escuridao',
  eletricidade: 'relampago',
  sombra: 'sombras',
  vermes: 'pragas',
};

const BY_SLUG = new Map<string, string>(
  DOMAIN_NAMES.map((name) => [domainSlug(name), name])
);

export function resolveDomain(
  written: string
): { slug: string; name: string } | undefined {
  const raw = domainSlug(written);
  const slug = DOMAIN_ALIASES[raw] ?? raw;
  const name = BY_SLUG.get(slug);
  return name ? { slug, name } : undefined;
}
