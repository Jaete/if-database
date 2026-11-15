/**
 * Plano dos talentos que faltam no catálogo (concedidos por outros talentos e
 * características, mas inexistentes). Puro: sem banco. Lê `talentos-a-criar.json`
 * (gerado por `scripts/previewTalentGrants.ts`) e aplica a revisão de escopo,
 * categoria e descrição feita à mão abaixo.
 *
 * Todos moram na coleção `talents`: os de classe com `classSlug`, porque
 * `classes.talents` é apagado pela reimportação da classe.
 */
import { talentSlug } from '../services/talentCatalog';

export const SOURCE_TAG = 'grant-gap';

/** Nomes de categoria exatamente como já existem na coleção `talents`. */
export const CAT_COMBAT = 'Talento de Combate';
export const CAT_GENERAL = 'Talentos Gerais';
export const CAT_STYLE = 'Talentos de Estilo';

export interface IRawMissing {
  name: string;
  scope: 'general' | 'class';
  classSlug?: string;
  category?: string;
  description?: string;
  descriptionSource: string;
  grantedBy: { ref: string; label: string }[];
  note?: string;
}

export interface IPlannedTalent {
  name: string;
  slug: string;
  scope: 'general' | 'class';
  classSlug?: string;
  category?: string;
  prerequisites?: string;
  description?: string;
  /** Texto preenchido a partir de uma origem: a staff precisa conferir. */
  check: boolean;
  reason: string;
  grantedBy: string[];
  /** Aviso de possível duplicata ou de nome suspeito. */
  warn?: string;
}

/** Gerais: nome -> [categoria, motivo]. Os demais são de classe. */
const GENERAL: Record<string, [string, string]> = {
  'Tiro Certeiro': [CAT_COMBAT, 'talento clássico de tiro (Tiro Certeiro)'],
  'Tiro Longo': [
    CAT_COMBAT,
    'talento clássico de tiro; concedido por 2 classes',
  ],
  'Mira Letal': [
    CAT_COMBAT,
    'talento clássico de tiro; concedido por 2 classes',
  ],
  'Tiro à Distância': [CAT_COMBAT, 'talento de tiro concedido por 2 classes'],
  'Tiro Focado': [
    CAT_COMBAT,
    'talento clássico de tiro, não é da identidade da classe',
  ],
  'Recarga Rápida': [CAT_COMBAT, 'talento clássico de armas à distância'],
  'Tiro Rápido': [CAT_COMBAT, 'talento clássico de armas à distância'],
  'Tiro Preciso Aprimorado': [
    CAT_COMBAT,
    'talento clássico de tiro; concedido por 2 classes',
  ],
  'Tiro de Despedida': [
    CAT_COMBAT,
    'talento clássico de combate; concedido por 2 classes',
  ],
  'Tiro Múltiplo': [CAT_COMBAT, 'talento clássico de tiro (Tiro Múltiplo)'],
  'Disparo em Movimento': [
    CAT_COMBAT,
    'talento clássico de tiro; concedido por 2 classes',
  ],
  'Foco em Arma': [CAT_COMBAT, 'talento clássico de jogo'],
  'Foco em Crítico': [CAT_COMBAT, 'talento clássico de jogo'],
  'Foco Crítico': [CAT_COMBAT, 'talento clássico de jogo'],
  'Crítico Sangrante': [CAT_COMBAT, 'talento clássico de crítico'],
  'Crítico Cansativo': [CAT_COMBAT, 'talento clássico de crítico'],
  'Combate Montado': [CAT_COMBAT, 'talento clássico de jogo'],
  'Ataque Poderoso': [CAT_COMBAT, 'talento clássico de jogo'],
  'Desviar Flechas': [CAT_COMBAT, 'talento clássico de jogo'],
  'Agarrar Flechas': [CAT_COMBAT, 'talento clássico de jogo'],
  'Destruição Aprimorada': [
    CAT_COMBAT,
    'talento clássico de manobra (Destruição Aprimorada)',
  ],
  'Reflexos de Combate': [CAT_COMBAT, 'talento clássico de jogo'],
  Perturbador: [
    CAT_STYLE,
    'talento da árvore de estilo (Golpe Pesado Aprimorado); concedido por 2 origens',
  ],
  'Golpeador Não Letal': [
    CAT_STYLE,
    'talento da árvore de estilo (Golpe Pesado Aprimorado)',
  ],
  'Domínio de Armas de Arremesso Explosivas': [
    CAT_STYLE,
    'talento da árvore de estilo (Golpe Pesado Aprimorado)',
  ],
  'Golpe Desarmado Aprimorado': [
    CAT_COMBAT,
    'talento clássico de jogo; concedido por 2 classes',
  ],
  'Combater com Duas Armas': [CAT_COMBAT, 'talento clássico de jogo'],
  'Combate com Duas Armas': [CAT_COMBAT, 'talento clássico de jogo'],
  'Luta com Duas Armas': [CAT_COMBAT, 'talento clássico de jogo'],
  'Luta com Duas Armas Aprimorada': [CAT_COMBAT, 'talento clássico de jogo'],
  'Aprimorar Derrubar': [CAT_COMBAT, 'talento clássico de manobra'],
  Mobilidade: [CAT_COMBAT, 'talento clássico de jogo; concedido por 3 origens'],
  'Acuidade com Arma': [CAT_COMBAT, 'talento clássico de jogo'],
  Correr: [CAT_GENERAL, 'talento clássico de jogo'],
  'Golpe com Escudo Aprimorado': [CAT_COMBAT, 'talento clássico de jogo'],
  'Foco em Escudo': [CAT_COMBAT, 'talento clássico de jogo'],
  'Aprimoramento em Agarrar': [CAT_COMBAT, 'talento clássico de manobra'],
  'Ficar Firme': [CAT_COMBAT, 'talento clássico de jogo'],
  Cortar: [CAT_COMBAT, 'talento clássico de jogo'],
  Avançar: [CAT_COMBAT, 'talento clássico de jogo'],
  'Exibição Cativante': [CAT_COMBAT, 'talento clássico de jogo'],
  'Destreza em Armas': [CAT_COMBAT, 'talento clássico de combate com armas'],
  'Desarmar Aprimorado': [CAT_COMBAT, 'talento clássico de manobra'],
  'Atropelar Aprimorado': [CAT_COMBAT, 'talento clássico de manobra'],
  'Proficiência em Armadura Média': [
    CAT_COMBAT,
    'talento clássico de proficiência',
  ],
  'Conjuração em Combate': [CAT_GENERAL, 'talento clássico de jogo'],
  Sobrevivente: [CAT_GENERAL, 'talento clássico de jogo'],
};

/** Estilo de classe que mantém a categoria de estilo, mesmo sendo da classe. */
const CLASS_CATEGORY: Record<string, string> = {
  'Estilo de Vigilância': CAT_STYLE,
};

/** Descrição só onde o texto é a regra do talento (nunca o texto da concessão). */
const DESCRIPTION_OK = new Set([
  'Mira Precisa',
  'Armeiro',
  'Destruição Aprimorada',
  'Canalizar Energia',
  'Coração de Inseto',
  'Golpe Duplo',
  'Conjuração em Combate',
  'Concentração Incomum',
  'Desviar Flechas',
  'Invocação Aprimorada',
]);

/** Onde a regra começa dentro do texto da origem (antes vem o texto da concessão). */
const DESCRIPTION_START: Record<string, RegExp> = {
  'Desviar Flechas': /Desviar Flechas: você pode/,
  'Invocação Aprimorada': /Efeito do Talento/,
};

const WARN: Record<string, string> = {
  'Combate Montado': 'possível duplicata de "Combatente Montado" (já existe)',
  'Arremessador em Investida':
    'possível duplicata de "Arremesso em Investida" (talento do Dragoon)',
  'Quebra-Magia':
    'possível duplicata de "Quebra de Magia" (talento de Guerreiros)',
  'Foco Crítico': 'possível duplicata de "Foco em Crítico" (também a criar)',
  'Foco em Crítico': 'possível duplicata de "Foco Crítico" (também a criar)',
  'Combater com Duas Armas':
    'possível duplicata de "Combate com Duas Armas" e "Luta com Duas Armas"',
  'Combate com Duas Armas':
    'possível duplicata de "Combater com Duas Armas" e "Luta com Duas Armas"',
  'Luta com Duas Armas':
    'possível duplicata de "Combater com Duas Armas" e "Combate com Duas Armas"',
  'Disparo em Movimento':
    'possível duplicata de "Tiro em Movimento" (também a criar)',
  'Tiro em Movimento':
    'possível duplicata de "Disparo em Movimento" (também a criar)',
  'Invocação Aprimorada':
    'possível duplicata de "Aprimorar Invocação" (já existe)',
  'Sonhador Lúcido': 'parecido com "Sonho Lúcido" (geral, já existe)',
  Ágil: 'a característica diz "o atirador": conferir se é mesmo de Guerreiros',
};

export function buildPlan(raw: IRawMissing[]): IPlannedTalent[] {
  return raw.map((item): IPlannedTalent => {
    const general = GENERAL[item.name];
    const text =
      DESCRIPTION_OK.has(item.name) && item.description
        ? sliceDescription(item.name, item.description)
        : undefined;
    const warn = [WARN[item.name], item.note].filter(Boolean).join('; ');
    const base = {
      name: item.name,
      slug: talentSlug(item.name),
      ...(text ? { description: text } : {}),
      check: !!text,
      grantedBy: item.grantedBy.map((g) => g.label),
      ...(warn ? { warn } : {}),
    };
    if (general) {
      return {
        ...base,
        scope: 'general',
        category: general[0],
        reason: general[1],
      };
    }
    if (!item.classSlug) {
      throw new Error(`Sem escopo nem classe para "${item.name}".`);
    }
    return {
      ...base,
      scope: 'class',
      classSlug: item.classSlug,
      category: CLASS_CATEGORY[item.name] ?? item.category,
      reason:
        'identidade da classe/arquétipo' +
        (item.grantedBy.length === 1 ? ' (uma só origem)' : ''),
    };
  });
}

function sliceDescription(name: string, text: string): string {
  const start = DESCRIPTION_START[name];
  const at = start ? text.search(start) : 0;
  return (at > 0 ? text.slice(at) : text).trim();
}

const esc = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');

function table(rows: IPlannedTalent[]): string {
  const head =
    '| Nome | Categoria | Concedido por | Descrição | Pré-req. | Motivo | Atenção |\n| --- | --- | --- | --- | --- | --- | --- |';
  const body = rows.map(
    (t) =>
      `| ${esc(t.name)} | ${esc(t.category ?? '—')} | ${esc(t.grantedBy.join('; '))} | ${
        t.description ? 'sim (conferir)' : 'não'
      } | ${esc(t.prerequisites ?? '—')} | ${esc(t.reason)} | ${esc(t.warn ?? '')} |`
  );
  return [head, ...body].join('\n');
}

export function renderPreview(plan: IPlannedTalent[]): string {
  const general = plan.filter((t) => t.scope === 'general');
  const byClass = new Map<string, IPlannedTalent[]>();
  for (const t of plan.filter((p) => p.scope === 'class')) {
    const list = byClass.get(t.classSlug!) ?? [];
    list.push(t);
    byClass.set(t.classSlug!, list);
  }
  const cats = new Map<string, number>();
  for (const t of plan)
    cats.set(t.category ?? '—', (cats.get(t.category ?? '—') ?? 0) + 1);

  const out = [
    '# Talentos a criar (prévia)',
    '',
    "Nada foi gravado. Todos vão para a coleção `talents` com `source: 'grant-gap'`; os de classe levam `classSlug` (assim sobrevivem à reimportação da classe). Pré-requisitos ficam vazios: nenhuma origem os informa. Descrição só onde o texto é a regra do talento, e sempre a conferir.",
    '',
    `## Gerais (${general.length})`,
    '',
    table(general),
  ];
  for (const [slug, list] of [...byClass].sort(([a], [b]) =>
    a.localeCompare(b)
  )) {
    out.push('', `## Classe: ${slug} (${list.length})`, '', table(list));
  }
  const withText = plan.filter((t) => t.description).length;
  out.push(
    '',
    '## Contagem',
    '',
    `- Total: **${plan.length}** (gerais ${general.length}, de classe ${plan.length - general.length})`,
    `- Com descrição (a conferir): **${withText}**; sem descrição: ${plan.length - withText}`,
    `- Com aviso de duplicata/nome: ${plan.filter((t) => t.warn).length}`,
    '- Por categoria:',
    ...[...cats].sort().map(([c, n]) => `  - ${c}: ${n}`),
    ''
  );
  return out.join('\n');
}
