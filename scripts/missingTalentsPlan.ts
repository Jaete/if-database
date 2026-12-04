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
  'Saque Rápido': [
    CAT_COMBAT,
    'talento clássico de combate; sem ele o nome casa com "Pontaria: Saque Rápido"',
  ],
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
  // Concedido por atirador (nv 1), arqueiro (nv 1) e dragoon (nv 5). Só
  // existia como habilidade do arquétipo Lançador Distante, que é uma das
  // origens que o concedem — conceder a si mesmo não é existir.
  'Tiro à Queima-Roupa': [
    CAT_COMBAT,
    'talento clássico de tiro; concedido por 3 classes',
  ],
  // Só o Lançador Distante (arquétipo do dragoon) cita, então a heurística de
  // "uma origem só" o puxaria para dentro da classe. Mas o texto dele é
  // "recebe o talento X como talento bônus, mesmo que não atenda aos
  // pré-requisitos" — frase que só faz sentido para talento que existe por si,
  // com pré-requisito próprio. Decisão do usuário: geral.
  'Arremessador em Investida': [
    CAT_COMBAT,
    'talento clássico de arremesso; concedido como bônus, logo existe por si',
  ],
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
    'unificado: "Tiro em Movimento" (Maestria do Atirador) é a mesma coisa',
  'Invocação Aprimorada':
    'possível duplicata de "Aprimorar Invocação" (já existe)',
  'Sonhador Lúcido': 'parecido com "Sonho Lúcido" (geral, já existe)',
  Ágil: 'a característica diz "o atirador": conferir se é mesmo de Guerreiros',
};

/**
 * Nomes que são o MESMO talento escrito de dois jeitos. O da esquerda deixa de
 * ser criado e as origens dele passam para o da direita.
 *
 * "Tiro em Movimento" aparece UMA vez no mundo inteiro, na Maestria no Estilo
 * Atirador — que é uma cópia quase literal da característica Mestre do Estilo
 * de Arco do Arqueiro, e essa escreve "Disparo em Movimento". Os pares batem um
 * a um (Mira Precisa ↔ Mira Precisa Avançada). Nenhum dos dois tem regra escrita
 * em lugar nenhum, então a decisão é de quem joga, e foi unificar.
 */
export const ALIAS: Record<string, string> = {
  'Tiro em Movimento': 'Disparo em Movimento',
};

/**
 * Junta os apelidos no nome canônico: o apelido some da lista e o que ele
 * concedia entra como origem do canônico. Apelido sem canônico na lista some
 * do mesmo jeito — o canônico já existe no catálogo e não há o que criar.
 */
export function mergeAliases(raw: IRawMissing[]): IRawMissing[] {
  const byName = new Map(raw.map((t) => [t.name, t]));
  const out: IRawMissing[] = [];
  for (const item of raw) {
    const canonical = ALIAS[item.name];
    if (!canonical) {
      out.push(item);
      continue;
    }
    const target = byName.get(canonical);
    if (!target) continue;
    for (const g of item.grantedBy) {
      if (!target.grantedBy.some((x) => x.ref === g.ref))
        target.grantedBy.push(g);
    }
  }
  return out;
}

/**
 * Talentos que a prévia NÃO enxerga como faltando, porque o nome casa por
 * engano com outro do catálogo, e que mesmo assim precisam existir.
 *
 * `resolve` (services/playerSheetLinks.service.ts) casa o nome citado com o
 * sufixo depois de ":" — de propósito, para "Pontaria: Saque Rápido" atender
 * quem cita só "Saque Rápido". Só que no Atirador isso credita o talento
 * errado: *Pontaria: Saque Rápido* é um talento de artilharia que CONCEDE
 * Saque Rápido, e o leitor passa a entender que ele concede a si mesmo.
 * Criar o geral resolve sozinho: `resolve` tenta o nome exato primeiro.
 */
const EXTRA: IRawMissing[] = [
  {
    name: 'Saque Rápido',
    scope: 'general',
    descriptionSource: '',
    grantedBy: [
      {
        ref: 'feature:atirador:estilo-do-atirador',
        label: 'Atirador / Estilo do Atirador',
      },
      {
        ref: 'talent:atirador:pontaria-saque-rapido',
        label: 'Atirador / Pontaria: Saque Rápido',
      },
    ],
    note: 'não aparecia na prévia: o nome casava com "Pontaria: Saque Rápido"',
  },
];

export function buildPlan(input: IRawMissing[]): IPlannedTalent[] {
  const known = new Set(input.map((t) => t.name));
  const raw = mergeAliases([
    ...input,
    ...EXTRA.filter((t) => !known.has(t.name)),
  ]);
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
