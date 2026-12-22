import type {
  IEvolution,
  IRaceProfile,
  IRaceTrait,
  ISubrace,
} from '../../db/races/race.d';
import {
  parseBonusOverride,
  parseCreationGrants,
  parseSpeed,
} from '../raceRules';
import {
  bonusItems,
  isFreeThree,
  overrideOf,
  readableBonus,
  sumBonus,
} from './aptitudes';
import {
  parseBlock,
  splitBlocks,
  splitList,
  type IParsedBlock,
} from './blocks';
import {
  choicesFromTables,
  grantProblems,
  patchTraits,
  type IChoiceTarget,
  type IProfileChoices,
  type IRaceChoices,
} from './choices';
import { speedText } from './info';
import { elementsOf } from './markdown';
import {
  clean,
  fold,
  MAX_LINE_CHARS,
  RACE_DOC_LIMITS,
  sanitizeDoc,
  slugify,
  stripParens,
} from './text';
import type {
  IRaceDocImage,
  IRaceDocIssue,
  IRaceDocOptions,
  IRaceDocResult,
  TRaceDocData,
  TReport,
} from './types';

/** Where the cropped art keeps the figure (CSS `object-position`). */
export const DEFAULT_IMAGE_FOCUS = '50% 10%';

const DOC = 'Documento';

/** Most issues returned; the rest are summarised in one last warning. */
export const MAX_ISSUES = 200;

const compact = <T extends object>(obj: T): T => {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === '') continue;
    if (Array.isArray(v) && v.length === 0 && k !== 'traits') continue;
    out[k] = v;
  }
  return out as T;
};

const APTITUDE_TRAITS = [
  'aptidoes raciais',
  'aptidoes sublimes',
  'aptidoes estelares',
];

/** Size, count and text limits (applies to every source of data). */
function checkLimits(data: TRaceDocData, report: TReport) {
  const L = RACE_DOC_LIMITS;
  const name = (where: string, text: string, what: string) => {
    if (text.length > L.name)
      report(
        'error',
        where,
        `${what} "${text.slice(0, 30)}…" passa de ${L.name} caracteres; encurte o nome.`
      );
  };
  const long = (where: string, text: string | undefined, what: string) => {
    if (text && text.length > L.longText)
      report(
        'error',
        where,
        `${what} passa de ${L.longText} caracteres; divida ou encurte o texto.`
      );
  };
  const cells = (where: string, trait: IRaceTrait) => {
    for (const table of [
      trait.table,
      ...(trait.options ?? []).map((o) => o.table),
    ]) {
      for (const cell of [
        ...(table?.head ?? []),
        ...(table?.rows.flat() ?? []),
      ]) {
        if (cell.length > L.cell) {
          report(
            'error',
            where,
            `Uma célula de tabela da habilidade "${trait.name}" passa de ${L.cell} caracteres; encurte-a.`
          );
          return;
        }
      }
    }
  };
  const profile = (where: string, p: IRaceProfile & { name?: string }) => {
    if (p.name) name(where, p.name, 'O nome');
    long(where, p.history, 'A apresentação');
    long(where, p.behavior, 'O texto de cultura');
    long(where, p.physical, 'O texto de anatomia');
    p.notes?.forEach((n) => long(where, n, 'Uma nota'));
    for (const f of p.facts ?? []) {
      if (f.label.length > L.cell || f.value.length > L.cell)
        report(
          'error',
          where,
          `A linha "${f.label.slice(0, 30)}" da tabela de informações passa de ${L.cell} caracteres.`
        );
    }
    if (p.traits.length > L.traitsPerBlock)
      report(
        'error',
        where,
        `Há ${p.traits.length} habilidades; o máximo é ${L.traitsPerBlock} por bloco.`
      );
    for (const t of p.traits) {
      name(where, t.name, 'O nome da habilidade');
      long(where, t.description, `A habilidade "${t.name}"`);
      cells(where, t);
      for (const o of t.options ?? []) {
        name(where, o.name, 'O nome da opção');
        long(where, o.description, `A opção "${o.name}"`);
      }
    }
  };
  if ((data.lineages?.length ?? 0) > L.lineages)
    report(
      'error',
      data.name,
      `Há ${data.lineages?.length} linhagens; o máximo é ${L.lineages}.`
    );
  for (const l of data.lineages ?? []) {
    name(data.name, l.name, 'O nome da linhagem');
    for (const [what, value] of [
      ['O elemento', l.element],
      ['A cor', l.color],
    ] as const)
      if (value.length > L.cell)
        report(
          'error',
          data.name,
          `${what} da linhagem "${l.name.slice(0, 30)}" passa de ${L.cell} caracteres.`
        );
  }
  profile(data.name, data);
  for (const s of data.subraces) profile(s.name, s);
  for (const e of data.evolutions ?? []) profile(e.name, e);
}

/**
 * Lê um documento de cadastro racial (markdown) e devolve a raça pronta para
 * gravar, os avisos/erros e as imagens. Puro: não toca em banco nem arquivo.
 * Com algum erro, NADA deve ser gravado.
 */
export function buildRaceDoc(
  rawText: string,
  options: IRaceDocOptions = {}
): IRaceDocResult {
  const result = buildRaw(rawText, options);
  const errors = result.issues.filter((i) => i.level === 'error');
  const warnings = result.issues.filter((i) => i.level === 'warning');
  const totals = { errors: errors.length, warnings: warnings.length };
  if (result.issues.length <= MAX_ISSUES) return { ...result, totals };
  const all = [...errors, ...warnings];
  const hidden = all.length - MAX_ISSUES + 1;
  const kept = all.slice(0, MAX_ISSUES - 1);
  kept.push({
    level: 'warning',
    where: DOC,
    message: `… e mais ${hidden} problemas não listados.`,
  });
  return { ...result, issues: kept, totals };
}

function buildRaw(
  rawText: string,
  options: IRaceDocOptions
): Omit<IRaceDocResult, 'totals'> {
  const issues: IRaceDocIssue[] = [];
  const images: IRaceDocImage[] = [];
  const report: TReport = (level, where, message, line) =>
    issues.push({ level, where, message, ...(line ? { line } : {}) });
  const error = (where: string, message: string, line?: number) =>
    report('error', where, message, line);
  const warn = (where: string, message: string, line?: number) =>
    report('warning', where, message, line);
  const fail = () => ({ data: null, issues, images });

  const bytes = new TextEncoder().encode(rawText).length;
  if (bytes > RACE_DOC_LIMITS.textBytes) {
    error(
      DOC,
      `O documento tem ${Math.ceil(bytes / 1024)} KB; o máximo é ${RACE_DOC_LIMITS.textBytes / 1024} KB. Corte o que não é cadastro.`
    );
    return fail();
  }
  const { text, tags, longLines, unclosedComment } = sanitizeDoc(rawText);
  if (longLines.length > 0) {
    error(
      DOC,
      `${longLines.length === 1 ? 'Uma linha passa' : `${longLines.length} linhas passam`} de ${MAX_LINE_CHARS} caracteres (primeira na linha ${longLines[0]}); quebre o texto em parágrafos.`,
      longLines[0]
    );
    return fail();
  }
  if (unclosedComment)
    warn(
      DOC,
      'Há um comentário "<!--" sem "-->"; ele e tudo depois dele foram ignorados.',
      unclosedComment
    );
  if (tags > 0)
    warn(
      DOC,
      `${tags} tag(s) HTML foram removidas do texto; o cadastro usa só markdown.`
    );

  const { blocks, conference, choiceSections } = splitBlocks(text, report);
  const raceBlock = blocks.find((b) => b.kind === 'race');
  if (!raceBlock) {
    error(
      DOC,
      'Não encontrei o título "# NOME — raça principal". O documento precisa começar a raça com ele (ex.: "# HUMANOS — raça principal").'
    );
    return fail();
  }

  const pending = options.pendingByName ?? new Set<string>();
  const preserved = options.preservedSlugs ?? {};
  const slugOf = (b: IParsedBlock) => preserved[fold(b.name)] ?? b.slug;

  // Os nomes das habilidades compartilhadas resolvem o "Substitui:" das demais.
  const race = parseBlock(raceBlock, [], pending, report);
  const sharedTraitNames = race.traits.map((t) => t.name);
  const subs = blocks
    .filter((b) => b.kind === 'sub')
    .map((b) => parseBlock(b, sharedTraitNames, pending, report));
  const evos = blocks
    .filter((b) => b.kind === 'evo')
    .map((b) => parseBlock(b, sharedTraitNames, pending, report));

  if (race.traits.length === 0)
    error(
      race.name,
      'A raça não tem habilidades compartilhadas. Acrescente "## Características compartilhadas" com ao menos uma habilidade ("### Nome").',
      race.line
    );
  if (subs.length > RACE_DOC_LIMITS.subraces)
    error(
      DOC,
      `Há ${subs.length} sub-raças; o máximo é ${RACE_DOC_LIMITS.subraces}.`
    );
  if (evos.length > RACE_DOC_LIMITS.evolutions)
    error(
      DOC,
      `Há ${evos.length} evoluções; o máximo é ${RACE_DOC_LIMITS.evolutions}.`
    );

  // ── Nomes e identificadores
  for (const b of [race, ...subs, ...evos]) {
    if (!b.slug)
      error(
        b.name,
        `O nome "${b.name}" não gera um identificador; use letras ou números no título.`,
        b.line
      );
  }
  for (const group of [subs, evos]) {
    const seen = new Set<string>();
    for (const b of group) {
      const slug = slugOf(b);
      if (seen.has(slug))
        error(
          b.name,
          `O identificador "${slug}" já é de outro bloco (nomes repetidos ou parecidos); renomeie um deles.`,
          b.line
        );
      seen.add(slug);
    }
  }

  // ── Escolhas de criação (tabela de dados do CLI ou seção do documento)
  const targetOf = (where: string): IChoiceTarget | undefined => {
    const f = fold(where);
    const traitNames = (b: IParsedBlock) => b.traits.map((t) => t.name);
    if (f === 'raca')
      return { kind: 'race', key: '', traitNames: traitNames(race) };
    const sub = /^sub-?raca\s+(.+)$/.exec(f);
    if (sub) {
      const b = subs.find((s) => fold(s.name) === sub[1]);
      return b && { kind: 'sub', key: slugOf(b), traitNames: traitNames(b) };
    }
    const evo = /^evolucao\s+(.+)$/.exec(f);
    if (evo) {
      const b = evos.find((e) => fold(e.name) === evo[1]);
      return b && { kind: 'evo', key: slugOf(b), traitNames: traitNames(b) };
    }
    return undefined;
  };
  const sectionTables = choiceSections.flatMap((s) =>
    elementsOf(s.lines).flatMap((el) => (el.t === 'table' ? [el.table] : []))
  );
  const choiceTables = sectionTables.filter(
    (t) => fold(t.head[0] ?? '') === 'onde'
  );
  for (const t of sectionTables) {
    if (!choiceTables.includes(t))
      warn(
        DOC,
        'Uma tabela de "Escolhas de criação" não começa com a coluna "Onde" e foi ignorada. Use | Onde | Habilidade | Tipo | Opções |.'
      );
  }
  let choices: IRaceChoices;
  if (options.choices) {
    choices = options.choices;
    if (choiceTables.length > 0)
      warn(
        DOC,
        'A seção "Escolhas de criação" foi ignorada: este importador usa a tabela de escolhas própria.'
      );
  } else {
    choices = choicesFromTables(choiceTables, {
      resolve: targetOf,
      error: (message, line) => error('Escolhas de criação', message, line),
    });
  }

  const patched = (
    where: string,
    traits: IRaceTrait[],
    own?: IProfileChoices
  ) => {
    const { traits: next, missing } = patchTraits(traits, own?.traits);
    for (const name of missing)
      error(
        where,
        `Escolhas de criação: a habilidade "${name}" não existe neste bloco; confira o nome.`
      );
    return next;
  };
  race.traits = patched(race.name, race.traits, choices);
  for (const b of subs)
    b.traits = patched(b.name, b.traits, choices.subraces?.[slugOf(b)]);
  for (const b of evos)
    b.traits = patched(b.name, b.traits, choices.evolutions?.[slugOf(b)]);
  for (const key of Object.keys(choices.subraces ?? {})) {
    if (!subs.some((b) => slugOf(b) === key))
      error(DOC, `Escolhas de criação: a sub-raça "${key}" não existe.`);
  }
  for (const key of Object.keys(choices.evolutions ?? {})) {
    if (!evos.some((b) => slugOf(b) === key))
      error(DOC, `Escolhas de criação: a evolução "${key}" não existe.`);
  }
  const grantsOf = [
    ['Raça', choices.creationGrants],
    ...Object.entries(choices.subraces ?? {}).map(
      ([k, v]) => [`Sub-raça ${k}`, v.creationGrants] as const
    ),
  ] as const;
  for (const [where, grants] of grantsOf) {
    const bad = grantProblems(grants);
    if (bad)
      error(
        'Escolhas de criação',
        `${where}: a concessão "${bad}" não é entendida pelo sistema e seria ignorada.`
      );
  }

  // Choice traits nobody described stay pending (only without a data table).
  if (!options.choices) {
    const covered = (g?: string) =>
      new Set(parseCreationGrants(g).map((e) => fold(e.label ?? '')));
    const check = (b: IParsedBlock, g?: string) => {
      const labels = covered(g);
      for (const t of b.traits) {
        const wants = fold(t.meta?.choice ?? '').includes('criacao');
        if (
          !wants ||
          t.options?.length ||
          t.meta?.status === 'pending' ||
          APTITUDE_TRAITS.includes(fold(t.name)) ||
          labels.has(fold(t.name))
        )
          continue;
        warn(
          b.name,
          `Escolha de criação pendente: "${t.name}" pede uma escolha na criação, mas o documento não diz como. Descreva-a na seção "Escolhas de criação (administrativo)".`,
          b.line
        );
      }
    };
    check(race, choices.creationGrants);
    for (const b of subs)
      check(b, choices.subraces?.[slugOf(b)]?.creationGrants);
    for (const b of evos)
      check(b, choices.evolutions?.[slugOf(b)]?.creationGrants);
  }

  // ── Contagens
  if (options.expected) {
    if (subs.length !== options.expected.subraces)
      error(
        DOC,
        `Esperava ${options.expected.subraces} sub-raças, achei ${subs.length}.`
      );
    if (evos.length !== options.expected.evolutions)
      error(
        DOC,
        `Esperava ${options.expected.evolutions} evoluções, achei ${evos.length}.`
      );
  } else {
    const compare = (
      listed: string | undefined,
      found: IParsedBlock[],
      plural: string,
      heading: string,
      row: string
    ) => {
      if (listed === undefined) {
        if (found.length > 0)
          warn(
            race.name,
            `A tabela "Informações gerais" não tem a linha "${row}"; não deu para conferir ${plural}.`,
            race.line
          );
        return;
      }
      const names = splitList(listed);
      for (const n of names) {
        if (!found.some((b) => fold(b.name) === fold(n)))
          error(
            race.name,
            `A tabela de informações lista ${n}, mas não há bloco "# ${heading} 01 — ${n.toUpperCase()}" ${heading === 'SUB-RAÇA' ? ` (ou apenas "# ${n.toUpperCase()}")` : ''}. Crie o bloco ou tire o nome da tabela.`,
            race.line
          );
      }
      for (const b of found) {
        if (!names.some((n) => fold(n) === fold(b.name)))
          error(
            b.name,
            `Há um bloco para ${b.name}, mas a tabela de informações não o lista em "${row}". Acrescente o nome à tabela.`,
            b.line
          );
      }
    };
    compare(
      race.info.knownSubs,
      subs,
      'as sub-raças',
      'SUB-RAÇA',
      'Sub-raças conhecidas'
    );
    compare(
      race.info.knownEvos,
      evos,
      'as evoluções',
      'EVOLUÇÃO',
      'Evoluções conhecidas'
    );
  }

  // ── Imagens
  const art = options.art ?? {};
  const imageOf = (b: IParsedBlock, where: string) => {
    if (!b.imageId || !b.imageUrl) {
      error(
        b.name,
        'Sem imagem. Acrescente **Imagem:** CÓDIGO — [Legenda](https://endereço) logo abaixo do título do bloco.',
        b.line
      );
      return undefined;
    }
    if (!b.imageUrl.startsWith('https://')) {
      error(
        b.name,
        `A URL da imagem (${b.imageUrl}) precisa começar com https://.`,
        b.line
      );
      return undefined;
    }
    const entry = art[b.imageId];
    if (entry && entry.url !== b.imageUrl)
      warn(
        b.name,
        `A URL de race-art.json (${entry.url}) difere do documento.`,
        b.line
      );
    const url = entry ? `/api/images/${entry.imageId}` : b.imageUrl;
    images.push({
      where,
      id: b.imageId,
      url,
      focus: DEFAULT_IMAGE_FOCUS,
      via: entry ? 'upload' : 'fallback',
    });
    return { url, focus: DEFAULT_IMAGE_FOCUS };
  };

  // Conferência de imagens: id → URL do documento (opcional).
  const confTables = conference.flatMap((lines) =>
    elementsOf(lines).flatMap((el) => (el.t === 'table' ? [el.table] : []))
  );
  const imageTable = confTables.find((t) =>
    ['id', 'identificador'].includes(fold(t.head[0] ?? ''))
  );
  const used = new Map(
    [race, ...subs, ...evos]
      .filter((b) => b.imageId)
      .map((b) => [b.imageId as string, b.imageUrl as string])
  );
  if (imageTable) {
    const listed = new Map(
      imageTable.rows.map((r) => [r[0], r[r.length - 1]] as const)
    );
    for (const [id, url] of used) {
      if (listed.get(id) !== url)
        error(
          DOC,
          `Imagem ${id}: a URL diverge da tabela de conferência; corrija uma das duas.`
        );
    }
    for (const id of listed.keys()) {
      if (!used.has(id))
        error(
          DOC,
          `Imagem ${id}: está na tabela de conferência mas nenhum bloco a usa.`
        );
    }
  }

  // ── Habilidades exclusivas (tabela de herança, opcional)
  const clauseName = (cell: string) => stripParens(cell);
  const inheritTable = confTables.find(
    (t) => fold(t.head[0] ?? '') === 'caracteristica'
  );
  if (inheritTable) {
    const columns = inheritTable.head.slice(1).map((h) => fold(h));
    const expectedBySub = new Map<string, Set<string>>();
    for (const sub of subs) expectedBySub.set(fold(sub.name), new Set());
    for (const col of columns) {
      if (!expectedBySub.has(col))
        error(
          DOC,
          `A tabela de herança cita a sub-raça "${col}", que não tem bloco no documento.`
        );
    }
    for (const row of inheritTable.rows) {
      const name = clauseName(row[0]);
      const exclusive = row.slice(1).map((c) => /^exclusiva/i.test(c));
      if (!exclusive.some(Boolean)) {
        if (!race.traits.some((t) => fold(t.name) === fold(name)))
          error(
            DOC,
            `A tabela de herança lista "${name}" como herdada, mas ela não está nas habilidades da raça.`
          );
        continue;
      }
      exclusive.forEach((is, idx) => {
        if (is) expectedBySub.get(columns[idx])?.add(fold(name));
      });
    }
    for (const sub of subs) {
      const want = expectedBySub.get(fold(sub.name)) ?? new Set<string>();
      const have = new Set(sub.traits.map((t) => fold(t.name)));
      for (const n of want)
        if (!have.has(n))
          error(
            sub.name,
            `Falta a habilidade exclusiva "${n}", que a tabela de herança atribui a esta sub-raça. Acrescente "## Características exclusivas" com ela.`,
            sub.line
          );
      for (const n of have)
        if (!want.has(n))
          error(
            sub.name,
            `A habilidade "${n}" não está marcada como "Exclusiva" na tabela de herança. Marque-a ou tire-a do bloco.`,
            sub.line
          );
    }
  } else {
    warn(
      DOC,
      'Não há tabela de conferência de herança (| Característica | Sub-raça… |); as habilidades exclusivas não foram conferidas.'
    );
    for (const sub of subs) {
      if (sub.traits.length === 0)
        warn(
          sub.name,
          'A sub-raça não tem habilidades exclusivas ("## Características exclusivas").',
          sub.line
        );
    }
  }
  if (evos.length > 0) {
    const evoTable = confTables.find((t) => fold(t.head[0] ?? '') === 'campo');
    if (!evoTable)
      warn(
        DOC,
        'Não há tabela de conferência das evoluções (| Campo | Evolução… |); as características evolutivas não foram conferidas.'
      );
    else {
      const row = evoTable.rows.find(
        (r) => fold(r[0]) === 'caracteristicas evolutivas'
      );
      evoTable.head.slice(1).forEach((h, idx) => {
        const evo = evos.find((e) => fold(e.name) === fold(h));
        if (!evo) {
          error(
            DOC,
            `A tabela de conferência cita a evolução "${h}", que não tem bloco no documento.`
          );
          return;
        }
        const names = (row?.[idx + 1] ?? '')
          .split(/,\s*|\s+e\s+/)
          .map(clean)
          .filter(Boolean);
        for (const n of names)
          if (!evo.traits.some((t) => fold(t.name) === fold(n)))
            error(
              evo.name,
              `Falta a característica evolutiva "${n}" citada na tabela de conferência.`,
              evo.line
            );
      });
    }
  }

  // ── Aptidões
  const FREE_THREE = {
    override: 'LIVRE+1, LIVRE+1, LIVRE+1',
    text: '+1 em três atributos à escolha',
  };
  const BY_SUBRACE = {
    override: 'NENHUM',
    text: 'Definido pela sub-raça: 3 pontos (2 fixos e 1 à escolha)',
  };
  const aptTrait = race.traits.find((t) => fold(t.name) === 'aptidoes raciais');
  const aptOf = new Map<string, { override: string; text: string }>();
  let raceApt = BY_SUBRACE;
  const checkOverride = (where: string, override: string, line?: number) => {
    if (!parseBonusOverride(override))
      error(where, `Aptidões inválidas: "${override}".`, line);
  };
  if (subs.length > 0) {
    if (aptTrait?.table) {
      for (const sub of subs) {
        const row = aptTrait.table.rows.find(
          (r) => fold(r[0]) === fold(sub.name)
        );
        if (!row) {
          error(
            sub.name,
            'Sem linha na tabela de "Aptidões Raciais". Acrescente uma linha com o nome da sub-raça.',
            sub.line
          );
          continue;
        }
        const fixed = bonusItems(row[1] ?? '').fixed;
        const free = [Number(/\d+/.exec(row[2] ?? '')?.[0] ?? 0)].filter(
          Boolean
        );
        const total = sumBonus(fixed, free);
        if (total !== 3)
          error(
            sub.name,
            `As aptidões somam ${total}; o total precisa ser 3 (ex.: +1 FOR e +1 CON na coluna fixa e +1 livre).`,
            sub.line
          );
        const override = overrideOf(fixed, free);
        checkOverride(sub.name, override, sub.line);
        aptOf.set(sub.slug, { override, text: readableBonus(fixed, free) });
        if (sub.info.apt) {
          const info = bonusItems(sub.info.apt.split(' — ')[0]);
          const a = overrideOf([...info.fixed].sort(), info.free);
          const b = overrideOf([...fixed].sort(), free);
          if (a !== b)
            warn(
              sub.name,
              `As aptidões da ficha da sub-raça (${a}) diferem da tabela (${b}); vale a tabela.`,
              sub.line
            );
        }
      }
    } else if (aptTrait && isFreeThree(aptTrait.description)) {
      raceApt = FREE_THREE;
    } else {
      error(
        race.name,
        'A habilidade "Aptidões Raciais" precisa de uma tabela por sub-raça (| Sub-raça | Distribuição fixa | Livre |) ou do texto "3 pontos de atributo, distribuídos livremente".',
        race.line
      );
    }
  } else if (race.info.apt) {
    const { fixed, free } = bonusItems(race.info.apt.split(' — ')[0]);
    const total = sumBonus(fixed, free);
    if (total !== 3)
      error(
        race.name,
        `As aptidões da raça somam ${total}; o total precisa ser 3 (ex.: "+1 FOR, +1 DES e +1 livre").`,
        race.line
      );
    const override = overrideOf(fixed, free);
    checkOverride(race.name, override, race.line);
    raceApt = { override, text: readableBonus(fixed, free) };
  } else if (aptTrait && isFreeThree(aptTrait.description)) {
    raceApt = FREE_THREE;
  } else {
    error(
      race.name,
      'A raça não tem sub-raças: informe a linha "| Aptidões | +1 FOR, +1 DES e +1 livre |" na tabela de informações gerais.',
      race.line
    );
  }

  // ── Perfil da raça
  const profileOf = (b: IParsedBlock): IRaceProfile => ({
    access: b.info.access,
    rarity: b.info.rarity,
    epithet: b.epithet,
    aka: b.aka,
    height: b.info.height,
    maturity: b.info.maturity,
    longevity: b.info.longevity,
    facts: b.info.facts,
    history: b.history,
    behavior: b.behavior,
    physical: b.physical,
    size: b.info.size,
    traits: b.traits,
    notes: b.notes,
  });

  const raceWalk = race.info.speed.walk;
  const raceProfile = compact({
    ...profileOf(race),
    speed: speedText(race.info.speed),
    abilityBonusOverride: raceApt.override,
    abilityScoreIncrease: raceApt.text,
    creationGrants: choices.creationGrants,
    familyLineExamples: choices.familyLineExamples,
  });
  if (raceProfile.speed) {
    const check = parseSpeed(raceProfile.speed);
    if (
      check.walk !== race.info.speed.walk ||
      check.fly !== race.info.speed.fly
    )
      error(
        race.name,
        `O deslocamento da raça não fecha com o texto gerado ("${raceProfile.speed}"); confira a linha "Deslocamento" da tabela.`,
        race.line
      );
  }

  // Disponibilidade por sexo (Fadas): coluna da tabela geral.
  const availability = new Map<string, 'M' | 'F'>();
  for (const table of race.extraTables) {
    const col = table.head.findIndex((h) => /disponibilidade/i.test(h));
    if (col === -1) continue;
    for (const row of table.rows) {
      const value = fold(row[col] ?? '');
      if (value.startsWith('masculin')) availability.set(fold(row[0]), 'M');
      else if (value.startsWith('feminin')) availability.set(fold(row[0]), 'F');
    }
  }

  const toSub = (b: IParsedBlock, evolution: boolean, where: string) => {
    const slug = slugOf(b);
    const own = b.info.speed;
    const hasOwn =
      own.walk !== undefined || own.fly !== undefined || own.swim !== undefined;
    const sp = hasOwn ? speedText(own, raceWalk) : undefined;
    if (sp) {
      const check = parseSpeed(sp);
      const want = { walk: own.walk ?? raceWalk, fly: own.fly, swim: own.swim };
      if (
        check.walk !== want.walk ||
        check.fly !== want.fly ||
        check.swim !== want.swim
      )
        error(
          b.name,
          `O deslocamento "${sp}" não fecha com o texto gerado; confira a linha "Deslocamento" da tabela.`,
          b.line
        );
    }
    const apt = aptOf.get(b.slug);
    const sex = availability.get(fold(b.name));
    let availabilityNote: string | undefined;
    if (sex) {
      const sentences = (b.history ?? '').split(/(?<=\.)\s+/);
      const at = sentences.findIndex((x) =>
        /dispon[ií]vel exclusivamente/i.test(x)
      );
      if (at !== -1) {
        const follow = /preexistentes/i.test(sentences[at + 1] ?? '')
          ? ` ${sentences[at + 1]}`
          : '';
        availabilityNote = `${sentences[at]}${follow}`;
      }
    }
    const subChoices = choices.subraces?.[slug];
    const profile = compact({
      ...profileOf(b),
      speed: sp,
      abilityBonusOverride: apt?.override,
      abilityScoreIncrease: apt?.text,
      creationGrants: subChoices?.creationGrants,
      familyLineExamples:
        subChoices?.familyLineExamples ??
        race.familyExamples?.get(fold(b.name)),
      availability: sex ? compact({ sex, note: availabilityNote }) : undefined,
      name: b.name,
      slug,
      image: imageOf(b, where),
    });
    if (evolution) {
      const origin = b.info.origin;
      return compact({
        ...profile,
        origin,
        abilityScoreIncrease:
          choices.evolutions?.[slug]?.abilityScoreIncrease ??
          profile.abilityScoreIncrease,
      }) as IEvolution;
    }
    return profile as ISubrace;
  };

  const subraces = subs.map((b) => toSub(b, false, `sub:${slugOf(b)}`));
  const evolutions = evos.map((b) => toSub(b, true, `evo:${slugOf(b)}`));
  // Aptidões Estelares: o conjunto vem da tabela da própria habilidade.
  const attrOfName: Record<string, string> = {
    forca: 'FOR',
    destreza: 'DES',
    constituicao: 'CON',
    inteligencia: 'INT',
    sabedoria: 'SAB',
    carisma: 'CAR',
  };
  for (const evo of evolutions) {
    const trait = evo.traits.find((t) => fold(t.name) === 'aptidoes estelares');
    if (trait?.table) {
      const items = trait.table.rows
        .filter((r) => attrOfName[fold(r[0])])
        .map((r) => `+${r[1].replace('+', '')} ${attrOfName[fold(r[0])]}`);
      const { fixed } = bonusItems(items.join(' '));
      const total = items.reduce(
        (n, i) => n + Number(/\d+/.exec(i)?.[0] ?? 0),
        0
      );
      evo.abilityScoreIncrease = `${readableBonus(fixed, [])} (total +${total})`;
    }
  }

  // Linhagens: slug da tabela de dados, ou gerado do nome.
  const lineageSlugs = new Set<string>();
  const lineages = race.lineages?.map((l) => {
    const given = choices.lineageSlugs?.[l.name];
    if (options.choices && !given)
      error(
        race.name,
        `A linhagem "${l.name}" não tem identificador na tabela de escolhas.`
      );
    const slug = given ?? (l.slug || slugify(l.name));
    if (!slug)
      error(
        race.name,
        `O nome da linhagem "${l.name}" não gera identificador.`
      );
    else if (lineageSlugs.has(slug))
      error(
        race.name,
        `Duas linhagens geram o identificador "${slug}"; renomeie uma delas.`
      );
    lineageSlugs.add(slug);
    return { ...l, slug };
  });

  const cover = imageOf(race, 'race');
  const data: TRaceDocData = {
    ...(raceProfile as IRaceProfile),
    name: race.name,
    slug: race.slug,
    unique: false,
    images: cover ? [cover] : [],
    subraces,
    managed: true,
    ...(options.baseOnlyEmpty ? { baseOnlyTraits: [] } : {}),
    ...(lineages ? { lineages } : {}),
    ...(evolutions.length ? { evolutions } : {}),
  };
  checkLimits(data, report);
  return { data, issues, images };
}
