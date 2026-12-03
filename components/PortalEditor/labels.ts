import { PORTAL_INDEX_KEYS } from '@/lib/portalLimits';
import { normalizePath } from './paths';
import { sectionById, sectionOfPath } from './sections';

// Names shown in error links and in the conflict diff.

// Exact fields (indexes stripped), for the sections whose form exists.
const FIELD_LABELS: Record<string, string> = {
  logo: 'Logo',
  eyebrow: 'Nome ao lado do logo',
  'hero.image': 'Imagem do hero',
  'hero.label': 'Selo acima da frase',
  'hero.lines': 'Frases do hero',
  'nav.label': 'Rótulo',
  'nav.icon': 'Ícone',
  'nav.href': 'Link',
  'nav.section': 'Ao clicar',
  'map.image': 'Imagem do mapa',
  'map.eyebrow': 'Sobretítulo',
  'map.title': 'Título',
  'map.items': 'Itens da lista',
  'map.action.label': 'Texto do botão',
  'map.action.href': 'Link do botão',
  'sections.*': 'Identificador',
  'sections.*.title': 'Título',
  'sections.*.copy': 'Texto',
  'sections.*.action.label': 'Texto do botão',
  'sections.*.action.href': 'Link do botão',
  'steps.action.label': 'Texto do botão',
  'steps.action.href': 'Link do botão',
  'steps.copy': 'Texto do diálogo',
  'regions.copy': 'Texto do diálogo',
  'quests.copy': 'Texto do diálogo',
  'quests.preview': 'Resumo na lista',
  'quests.status': 'Situação',
  'events.subtitle': 'Tipo',
  'events.copy': 'Texto do diálogo',
  'events.day': 'Dia',
  'events.month': 'Mês',
  'characters.copy': 'Texto do diálogo',
  'characters.title': 'Nome',
  'regions.title': 'Nome',
  'topics.title': 'Título do tópico',
  'topics.icon': 'Ícone',
  'topics.label': 'Rótulo na lista',
  'topics.category': 'Categoria no diálogo',
  'topics.copy': 'Resumo',
  'socials.name': 'Nome',
  'socials.icon': 'Ícone',
  'socials.href': 'Link',
  'footer.image': 'Imagem do rodapé',
  'footer.quote': 'Citação',
  'footer.communityTitle': 'Título das redes',
  journeyTitle: 'Título acima do guia',
  worldTitle: 'Título acima das regiões',
  'labels.steps': 'Rótulo dos passos',
  'labels.regions': 'Rótulo das regiões',
  'labels.characters': 'Rótulo dos personagens',
  ...Object.fromEntries(
    PORTAL_INDEX_KEYS.flatMap((key) => [
      [`headings.${key}.title`, 'Título'],
      [`headings.${key}.icon`, 'Ícone'],
      [`headings.${key}.action`, 'Botão “ver todas”'],
      [`headings.${key}.indexTitle`, 'Título da janela “ver todas”'],
    ])
  ),
};

// Fallback by the last segment, for the items of the sections still to come.
const LEAF_LABELS: Record<string, string> = {
  title: 'Título',
  subtitle: 'Subtítulo',
  copy: 'Texto',
  image: 'Imagem',
  symbol: 'Símbolo',
  icon: 'Ícone',
  tone: 'Tom',
  label: 'Rótulo',
  href: 'Link',
  name: 'Nome',
  status: 'Situação',
  preview: 'Resumo',
  date: 'Data',
  day: 'Dia',
  month: 'Mês',
  role: 'Papel',
  focusY: 'Enquadramento',
  category: 'Categoria',
  author: 'Autor',
  replies: 'Respostas',
  views: 'Visualizações',
  lastPoster: 'Última resposta de',
  lastWhen: 'Quando',
  action: 'Botão',
  indexTitle: 'Título da janela',
  communityTitle: 'Título das redes',
  quote: 'Citação',
  journeyTitle: 'Título acima do guia',
  worldTitle: 'Título acima das regiões',
};

/**
 * "Aventuras › 2 · Resumo": section, item number and field for a path. Reads
 * as plain text; the item title is added by the caller when it knows it.
 */
export function describePath(rawPath: string): {
  section: string;
  item: number | null;
  field: string;
} {
  const path = normalizePath(rawPath);
  const segments = path.split('.');
  const id = sectionOfPath(path);
  // Menu dialogs are a record: `sections.<key>.title`, no index.
  const dialogKey = segments[0] === 'sections' ? segments[1] : undefined;
  const lookup =
    dialogKey === undefined
      ? segments
      : ['sections', '*', ...segments.slice(2)];
  const index = lookup.findIndex((segment) => /^\d+$/.test(segment));
  const bare = lookup.filter((segment) => !/^\d+$/.test(segment)).join('.');
  const field =
    FIELD_LABELS[bare] ?? LEAF_LABELS[lookup[lookup.length - 1]] ?? bare;
  // `hero.lines.0` is a line of a list of strings, not an item of a list.
  const isItem = index >= 0 && lookup.length > index + 1;
  const line = index >= 0 && !isItem ? ` ${Number(lookup[index]) + 1}` : '';
  return {
    section: id ? sectionById(id).name : 'Conteúdo',
    item: isItem ? Number(lookup[index]) + 1 : null,
    field: `${dialogKey ? `Diálogo ${dialogKey} · ` : ''}${field || 'Conteúdo'}${line}`,
  };
}

export function labelOfPath(path: string): string {
  const { item, field } = describePath(path);
  return item === null ? field : `Item ${item} · ${field}`;
}
