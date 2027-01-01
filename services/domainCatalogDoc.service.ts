import type IDomain from '../db/domains/domain';
import { resolveDomain } from '../db/l10n/domains';

/**
 * Parser of the narrator's Divine Domain Catalog. Everything from the private
 * appendix on is cut before anything is read, and text is kept literal.
 */

const APPENDIX = /^# Apêndice privado/m;
const SPELLS_TITLE = 'Magias autorizadas';
const CIRCLES = [1, 2, 3, 4, 5, 6];
const POWER_LEVELS = [1, 9];

export interface IParsedDomain {
  domain: IDomain;
  /** The heading as written, which may be an alias of the canonical name. */
  writtenName: string;
  warnings: string[];
}

export interface IDomainCatalog {
  domains: IParsedDomain[];
  /** Headings that match no canonical domain, and so are not imported. */
  unknown: string[];
}

const paragraphs = (text: string): string[] =>
  text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p && !/^-{3,}$/.test(p));

const joined = (lines: string[]): string =>
  paragraphs(lines.join('\n')).join('\n\n');

function parseDomain(
  identity: { slug: string; name: string },
  writtenName: string,
  group: string,
  body: string
): IParsedDomain {
  const warnings: string[] = [];
  const [intro, ...subsections] = body.split(/^### /m);
  const powers: NonNullable<IDomain['powers']> = [];
  const grantedSpells: NonNullable<IDomain['grantedSpells']> = [];
  const description = joined([intro]);

  for (const subsection of subsections) {
    const [heading, ...rest] = subsection.split('\n');
    const text = joined(rest);
    const power = /^(.+?) \(nível (\d+)\)\s*$/.exec(heading.trim());
    if (power) {
      powers.push({ level: Number(power[2]), name: power[1], text });
    } else if (heading.trim() === SPELLS_TITLE) {
      for (const line of text.split('\n').filter((l) => l.trim())) {
        const spell = /^- (\d)º círculo: (.+?)\s*$/.exec(line);
        if (spell) {
          grantedSpells.push({ name: spell[2], level: Number(spell[1]) });
        } else warnings.push(`linha de magia não reconhecida: "${line}"`);
      }
    } else {
      warnings.push(`seção não reconhecida: "${heading.trim()}"`);
    }
  }

  const missing = [
    !description && 'descrição',
    (powers.map((p) => p.level).join() !== POWER_LEVELS.join() ||
      powers.some((p) => !p.text)) &&
      'um poder de nível 1 e um de nível 9',
    grantedSpells.map((s) => s.level).join() !== CIRCLES.join() &&
      'uma magia por círculo',
  ].filter(Boolean);
  if (missing.length) warnings.push(`faltando: ${missing.join(', ')}`);

  return {
    domain: { ...identity, group, description, powers, grantedSpells },
    writtenName,
    warnings,
  };
}

export function parseDomainCatalog(markdown: string): IDomainCatalog {
  const source = markdown.replace(/\r\n/g, '\n');
  const cut = source.search(APPENDIX);
  // Without the marker there is no telling where the private part starts.
  if (cut < 0) throw new Error('Marcador do apêndice privado não encontrado.');

  const domains: IParsedDomain[] = [];
  const unknown: string[] = [];
  // The first chapter is the title with the shared acquisition rules.
  const chapters = source.slice(0, cut).split(/^# /m).filter(Boolean).slice(1);
  for (const chapter of chapters) {
    const [group, ...rest] = chapter.split('\n');
    for (const section of rest.join('\n').split(/^## /m).slice(1)) {
      const [heading, ...lines] = section.split('\n');
      const written = heading.trim();
      const identity = resolveDomain(written);
      if (!identity) {
        unknown.push(written);
        continue;
      }
      if (domains.some((d) => d.domain.slug === identity.slug)) {
        throw new Error(`Domínio repetido no catálogo: ${written}`);
      }
      domains.push(
        parseDomain(identity, written, group.trim(), lines.join('\n'))
      );
    }
  }
  return { domains, unknown };
}
