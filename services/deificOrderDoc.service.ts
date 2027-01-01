import type IDeificOrder from '../db/deificOrders/deificOrder';
import type {
  TAspectKind,
  TChannelingAffinity,
} from '../db/deificOrders/deificOrder';
import { classSlug } from '../db/l10n/classes';
import { deitySlug } from './deityTopic.service';

/**
 * Parser of the narrator's Deific Orders document. Everything from the private
 * appendix on is cut before anything is read, and text is kept literal.
 */

const APPENDIX = /^# Apêndice privado/m;
const SHARED_TITLE = 'Conteúdo de classe — regras compartilhadas';
const CIRCLES = [1, 2, 3, 4, 5, 6];

const ASPECT_KINDS: Record<string, TAspectKind> = {
  Ímpeto: 'impeto',
  Amparo: 'amparo',
  Revelação: 'revelacao',
};

export interface IParsedOrder {
  order: IDeificOrder;
  deityName: string;
  /** As listed by the document; the deity stays the source of both. */
  domains: string[];
  weapons: string[];
  warnings: string[];
}

export interface IOrdersDocument {
  sharedRules: string[];
  orders: IParsedOrder[];
}

const paragraphs = (text: string): string[] =>
  text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

function parseOrder(
  name: string,
  deityName: string,
  body: string
): IParsedOrder {
  const warnings: string[] = [];
  const [intro, ...subsections] = body.split(/^### /m);

  const field = (label: string): string =>
    new RegExp(`^\\*\\*${label}[^*]*:\\*\\*\\s*(.+?)\\.?\\s*$`, 'm').exec(
      intro
    )?.[1] ?? '';

  const presentation = paragraphs(intro.split(/^\*\*Domínios/m)[0]).join(
    '\n\n'
  );
  const domains = field('Domínios elegíveis')
    .split(',')
    .map((d) => d.trim())
    .filter(Boolean);
  const weapons = field('Armas? prediletas?')
    .split(';')
    .map((w) => w.trim())
    .filter(Boolean);
  const affinity = (
    { Sagrada: 'sagrada', Sombria: 'sombria' } as Record<
      string,
      TChannelingAffinity
    >
  )[field('Afinidade de Canalizar Energia')];

  const order: IDeificOrder = {
    slug: classSlug(name),
    name,
    deitySlug: deitySlug(deityName),
    classSlug: 'clerigo',
    presentation,
    affinity,
    grantedSpells: [],
    aspects: [],
  };

  for (const subsection of subsections) {
    const [heading, ...rest] = subsection.split('\n');
    const text = paragraphs(rest.join('\n')).join('\n\n');
    const ability = /^(.+?) \(nível (\d+)\)\s*$/.exec(heading.trim());
    if (ability?.[2] === '1') {
      order.levelOneAbility = { name: ability[1], text };
    } else if (ability?.[2] === '19') {
      const kind = ASPECT_KINDS[ability[1].split(' ').pop() ?? ''];
      if (kind) order.aspects.push({ kind, name: ability[1], text });
      else warnings.push(`Aspecto desconhecido: "${ability[1]}"`);
    } else if (heading.startsWith('Magias autorizadas')) {
      for (const [, level, spell] of text.matchAll(
        /^- (\d)º círculo: (.+?)\s*$/gm
      )) {
        order.grantedSpells.push({ name: spell, level: Number(level) });
      }
    } else {
      warnings.push(`seção não reconhecida: "${heading.trim()}"`);
    }
  }

  const missing = [
    !presentation && 'apresentação',
    !domains.length && 'domínios',
    !weapons.length && 'arma',
    !affinity && 'afinidade',
    !order.levelOneAbility?.text && 'habilidade de nível 1',
    order.aspects.length !== 1 && 'Aspecto',
    order.grantedSpells.map((s) => s.level).join() !== CIRCLES.join() &&
      'uma magia por círculo',
  ].filter(Boolean);
  if (missing.length) warnings.push(`faltando: ${missing.join(', ')}`);

  return { order, deityName, domains, weapons, warnings };
}

export function parseOrdersDocument(markdown: string): IOrdersDocument {
  const source = markdown.replace(/\r\n/g, '\n');
  const cut = source.search(APPENDIX);
  // Without the marker there is no telling where the private part starts.
  if (cut < 0) throw new Error('Marcador do apêndice privado não encontrado.');
  const publicPart = source.slice(0, cut);

  let sharedRules: string[] = [];
  const orders: IParsedOrder[] = [];
  for (const chapter of publicPart.split(/^# /m)) {
    const [title, ...rest] = chapter.split('\n');
    const body = rest.join('\n');
    if (title.trim() === SHARED_TITLE) {
      sharedRules = paragraphs(body);
    } else if (title.startsWith('Deuses ')) {
      for (const section of body.split(/^## /m).slice(1)) {
        const [heading, ...lines] = section.split('\n');
        const match = /^(.+?) — (.+?)\s*$/.exec(heading);
        if (match)
          orders.push(parseOrder(match[1], match[2], lines.join('\n')));
      }
    }
  }
  return { sharedRules, orders };
}
