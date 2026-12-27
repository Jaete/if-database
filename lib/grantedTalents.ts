import type {
  IClassFeature,
  IClassLevel,
  ITalent,
} from '../db/classes/class.d';
import type { GrantTarget, ITalentGrant } from './talentGrants';
import {
  archSourceRef,
  catalogSourceRef,
  featureSourceRef,
  generalSourceRef,
  talentSourceRef,
} from './talentGrants';
import { archetypeFeatureLevel } from './archetypeFeatureLevel';
import { talentNameKeys } from './talentLock';
import {
  archetypePickOf,
  classSlug as slugOf,
  featureKey,
} from '../db/l10n/classes';

/**
 * Talentos CONCEDIDOS, derivados na leitura. Puro: sem banco, sem React.
 *
 * A ficha guarda só o que foi ESCOLHIDO (`talents`, `featureChoices`,
 * `archetype`, `catalogPicks`, `grantPicks`). Cada uma dessas origens pode ter uma definição
 * de concessão (coleção `talentgrants`); aqui elas viram:
 *   - `granted`: os talentos fixos, que entram sozinhos ("recebe X como talento
 *     bônus"), sem ocupar vaga;
 *   - `pending`: as escolhas ainda sem resposta (lista, categoria, texto livre).
 *     Só informam, EXCETO a de lista (`oneOf`): essa vira um passo da subida de
 *     nível, a resposta é gravada em `grantPicks` e, com ela, a concessão passa
 *     de `pending` para `granted` na leitura seguinte.
 * Nada daqui é gravado: a leitura recalcula a cada vez, então reabrir um nível
 * ou trocar o talento de origem faz o concedido sumir sozinho.
 */

export interface IGrantOrigin {
  ref: string;
  /** O nome da origem ("Pontaria: Crítico", "Estilo do Atirador"). */
  label: string;
  kind: GrantSourceKindName;
  /** O nível em que a origem foi alcançada ou tomada. */
  level: number;
}

export type GrantSourceKindName =
  | 'talent'
  | 'feature'
  | 'arch'
  | 'cat'
  | 'general'
  | 'race';

export interface IGrantedTalent {
  /** O nome como o catálogo o escreve; sem catálogo, como o texto o cita. */
  name: string;
  /** `ITalentOption.key`, quando o talento existe no catálogo. */
  key?: string;
  level: number;
  grantedBy: IGrantOrigin;
  /** "é tratado como se tivesse": conta como possuir, sem ocupar vaga. */
  treatAs?: boolean;
  note?: string;
  /** A ficha já tinha o talento: nada a mais é devolvido. */
  alreadyOwned?: boolean;
  /** O nome não existe no catálogo: a ficha mostra o trecho da origem. */
  offCatalog?: boolean;
  /** O trecho do texto da origem (só quando `offCatalog`). */
  excerpt?: string;
}

export interface IPendingGrant {
  /** Estável: `<ref>#<id>` ou `<ref>#<id>@<nível>`. */
  id: string;
  grantedBy: IGrantOrigin;
  level: number;
  target: GrantTarget;
  /** Texto curto do que falta escolher ("um talento de combate"). */
  label: string;
  count: number;
  ignorePrerequisites?: boolean;
  treatAs?: boolean;
  note?: string;
  /** A concessão fixa caiu num talento que a ficha já tinha: vale a alternativa. */
  because?: 'already-owned';
  excerpt?: string;
  /**
   * Só em `oneOf`: os nomes que ainda se pode escolher (os da concessão mais os
   * trazidos por `includeFrom`, sem o que a ficha já escolheu noutra concessão).
   */
  options?: string[];
}

/** A resposta a uma concessão `oneOf`, como fica gravada na ficha. */
export interface IGrantPick {
  /** `IPendingGrant.id` da concessão respondida. */
  grant: string;
  /** O nome escolhido, como o catálogo ou o texto o escreve. */
  name: string;
  /** O nível em que a escolha foi selada. */
  level: number;
}

export interface IGrantSheet {
  level: number;
  /** Os talentos escolhidos, como estão gravados. */
  talents: { key: string; level: number; name: string }[];
  archetype?: { slug?: string; features?: string[] } | null;
  featureChoices?: { level: number; name: string }[];
  catalogPicks?: { catalog: string; item: string; level: number }[];
  /** As respostas às concessões de escolha (`oneOf`). */
  grantPicks?: IGrantPick[];
  /** As refs `race:…` das habilidades que a raça da ficha concede. */
  raceRefs?: string[];
}

export interface IGrantClass {
  slug: string;
  levels?: IClassLevel[];
  features?: Pick<IClassFeature, 'name'>[];
  archetypes?: {
    slug: string;
    features?: Pick<IClassFeature, 'name' | 'level' | 'description'>[];
  }[];
  talents?: Pick<ITalent, 'name'>[];
}

export interface IGrantDefinition {
  ref: string;
  sourceKind: GrantSourceKindName;
  sourceName: string;
  sourceLevel?: number;
  grants: ITalentGrant[];
  sourceText?: string;
}

export interface IDeriveOptions {
  /** Acha o talento do catálogo pelo nome; ausente = nada é "fora do catálogo". */
  resolve?: (name: string) => { key: string; name: string } | undefined;
  /** As chaves de talento de classe, na ordem de `classTalentOptions`. */
  classTalentKeys?: ReadonlySet<string>;
}

export interface IDerivedGrants {
  granted: IGrantedTalent[];
  pending: IPendingGrant[];
}

const NUMBER_WORDS = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis'];

/** O alvo da concessão em palavras, para a linha de "escolha pendente". */
export function describeGrantTarget(target: GrantTarget, count = 1): string {
  const n = count > 1 ? (NUMBER_WORDS[count] ?? String(count)) : 'um';
  switch (target.kind) {
    case 'named':
      return target.names.join(' e ');
    case 'oneOf':
      return `${n} dos seguintes: ${target.names.join(', ')}${
        target.includeFrom?.length ? ' ou os da habilidade anterior' : ''
      }`;
    case 'category':
      return `${n} talento de ${target.category}`;
    case 'requires':
      return `${n} talento que exija ${target.name}${
        target.orSelf ? ` (ou o próprio ${target.name})` : ''
      }`;
    case 'classList':
      return `${n} talento de ${target.classSlug}`;
    case 'free':
      return target.label;
  }
}

type OneOfTarget = Extract<GrantTarget, { kind: 'oneOf' }>;

/** A origem sem o último segmento: "feature:atirador" para uma característica. */
const scopeOf = (ref: string) => ref.slice(0, ref.lastIndexOf(':'));

/**
 * Os nomes que uma concessão `oneOf` oferece: os próprios mais os de cada
 * `includeFrom`. "previous:N" é a N-ésima origem ANTERIOR do mesmo tipo e da
 * mesma classe (ou arquétipo) que também tem uma concessão `oneOf`, em ordem de
 * nível. Só entram os nomes PRÓPRIOS da anterior (não os que ela mesma trouxe),
 * porque a Maestria já lista `previous:1` e `previous:2` explicitamente.
 * Sem repetir; um `previous:N` sem origem correspondente é ignorado.
 */
export function resolveOneOfNames(
  ref: string,
  target: OneOfTarget,
  defs: readonly IGrantDefinition[]
): string[] {
  const self = defs.find((d) => d.ref === ref);
  const ownNames = (d: IGrantDefinition) =>
    d.grants.flatMap((g) => (g.target.kind === 'oneOf' ? g.target.names : []));
  const names = [...target.names];
  if (self && target.includeFrom?.length) {
    const chain = defs
      .filter(
        (d) =>
          d.sourceKind === self.sourceKind &&
          scopeOf(d.ref) === scopeOf(self.ref) &&
          d.grants.some((g) => g.target.kind === 'oneOf')
      )
      .sort(
        (a, b) =>
          (a.sourceLevel ?? 0) - (b.sourceLevel ?? 0) ||
          a.ref.localeCompare(b.ref, 'pt-BR')
      );
    const at = chain.findIndex((d) => d.ref === ref);
    for (const from of target.includeFrom) {
      const n = Number(/^previous:(\d+)$/.exec(from)?.[1]);
      const source = n >= 1 ? chain[at - n] : undefined;
      if (at >= 0 && source) names.push(...ownNames(source));
    }
  }
  const seen = new Set<string>();
  return names.filter((name) => {
    const keys = talentNameKeys(name);
    if (keys.some((k) => seen.has(k))) return false;
    for (const k of keys) seen.add(k);
    return true;
  });
}

interface IOccurrence {
  def: IGrantDefinition;
  /** Nível em que a origem vale para esta ocorrência. */
  level: number;
  /** A 2ª vez que o mesmo talento é tomado: vale `onRepeat`. */
  repeat: boolean;
}

/** A chave de talento sem o sufixo de duplicata ("slug~2"). */
const baseKey = (key: string) => key.split('~')[0];

/**
 * As origens que valem na ficha, cada uma com o nível em que passou a valer.
 * A mesma origem pode aparecer mais de uma vez (talento pego duas vezes).
 */
function collectOccurrences(
  sheet: IGrantSheet,
  klass: IGrantClass | null,
  defs: Map<string, IGrantDefinition>,
  opts: IDeriveOptions
): IOccurrence[] {
  const out: IOccurrence[] = [];
  const add = (ref: string, level: number, repeat = false) => {
    const def = defs.get(ref);
    if (def) out.push({ def, level: Math.max(1, level), repeat });
  };

  // ── talentos escolhidos (cada vez que foi tomado) ──
  const seen = new Map<string, number>();
  for (const t of sheet.talents) {
    const isClass = klass && opts.classTalentKeys?.has(t.key);
    const ref = isClass
      ? talentSourceRef(klass.slug, t.key.split(':').slice(1).join(':'))
      : generalSourceRef(baseKey(t.key));
    const n = seen.get(ref) ?? 0;
    seen.set(ref, n + 1);
    add(ref, t.level, n > 0);
  }

  if (klass) {
    // ── características alcançadas até o nível ──
    // Mesma regra de `getGrantedClassAbilities`: só concessão de uma opção,
    // sem `*`; "Arquétipo" e "Habilidade de Arquétipo" são pedidos de escolha.
    const featureNames = new Map(
      (klass.features ?? []).map((f) => [featureKey(f.name), f.name])
    );
    const refOf = (name: string) =>
      featureSourceRef(
        klass.slug,
        slugOf(featureNames.get(featureKey(name)) ?? name)
      );
    const reached = new Set<string>();
    const reach = (name: string, level: number) => {
      const key = featureKey(name);
      if (!key || reached.has(key)) return;
      reached.add(key);
      add(refOf(name), level);
    };
    for (const row of [...(klass.levels ?? [])]
      .filter((r) => r.level <= sheet.level)
      .sort((a, b) => a.level - b.level)) {
      for (const cell of row.grants ?? []) {
        if (cell.options.length !== 1) continue;
        const [option] = cell.options;
        if (option.requiresPrerequisite) continue;
        const pick = archetypePickOf(option.name);
        if (pick) {
          if (pick.rest) reach(pick.rest, row.level);
          continue;
        }
        reach(option.name, row.level);
      }
    }
    // ── características escolhidas entre opções ──
    for (const choice of sheet.featureChoices ?? []) {
      if (choice?.name) reach(choice.name, Number(choice.level) || 1);
    }

    // ── habilidades de arquétipo escolhidas, dentro do nível ──
    const arch = (klass.archetypes ?? []).find(
      (a) => a.slug === sheet.archetype?.slug
    );
    if (arch) {
      const taken = new Set((sheet.archetype?.features ?? []).map(featureKey));
      for (const f of arch.features ?? []) {
        if (!taken.has(featureKey(f.name))) continue;
        const at = archetypeFeatureLevel(f) ?? 1;
        if (at > sheet.level) continue;
        add(archSourceRef(klass.slug, arch.slug, slugOf(f.name)), at);
      }
    }

    // ── listas de escolha da classe ──
    for (const pick of sheet.catalogPicks ?? []) {
      add(
        catalogSourceRef(klass.slug, pick.catalog, slugOf(pick.item)),
        Number(pick.level) || 1
      );
    }
  }

  // ── raça ──
  for (const ref of sheet.raceRefs ?? []) add(ref, 1);

  return out;
}

/**
 * Junta as concessões das origens da ficha. `defs` são as definições
 * (`loadGrantsForClass`). Os fixos vêm ordenados por nível.
 */
export function deriveGrantedTalents(
  sheet: IGrantSheet,
  klass: IGrantClass | null,
  defs: readonly IGrantDefinition[],
  opts: IDeriveOptions = {}
): IDerivedGrants {
  const byRef = new Map(defs.map((d) => [d.ref, d]));
  const occurrences = collectOccurrences(sheet, klass, byRef, opts);

  interface IEmit {
    occ: IOccurrence;
    grant: ITalentGrant;
    target: GrantTarget;
    level: number;
    because?: 'already-owned';
  }
  const emits: IEmit[] = [];
  for (const occ of occurrences) {
    for (const grant of occ.def.grants) {
      const base = occ.repeat ? grant.onRepeat : grant.target;
      if (!base) continue;
      const levels = grant.levels?.length
        ? grant.levels.filter((l) => l <= sheet.level)
        : [occ.level];
      for (const l of levels) {
        emits.push({
          occ,
          grant,
          target: base,
          level: Math.max(l, occ.level),
        });
      }
    }
  }
  emits.sort((a, b) => a.level - b.level);

  // O que a ficha já tinha: os talentos escolhidos e, em ordem de nível, o que
  // outra concessão fixa já entregou.
  const owned = new Set<string>();
  for (const t of sheet.talents) {
    for (const k of talentNameKeys(t.name)) owned.add(k);
  }

  const granted: IGrantedTalent[] = [];
  const pending: IPendingGrant[] = [];
  const multi = new Set<string>();
  // O que a ficha já escolheu em alguma concessão de lista: não se oferece de novo.
  const takenKeys = (sheet.grantPicks ?? []).flatMap((p) =>
    talentNameKeys(p.name)
  );
  for (const e of emits) {
    const { def } = e.occ;
    const grantedBy: IGrantOrigin = {
      ref: def.ref,
      label: def.sourceName,
      kind: def.sourceKind,
      level: e.occ.level,
    };
    const count = e.grant.count && e.grant.count > 1 ? e.grant.count : 1;
    const levelTag = e.grant.levels?.length ? `@${e.level}` : '';
    const repeatTag = e.occ.repeat ? '+' : '';
    const id = `${def.ref}#${e.grant.id}${levelTag}${repeatTag}`;
    const dup = multi.has(id);
    multi.add(id);
    const pendingId = dup ? `${id}~${emits.indexOf(e)}` : id;

    const pushPending = (target: GrantTarget, because?: 'already-owned') =>
      pending.push({
        id: because ? `${pendingId}:alt` : pendingId,
        grantedBy,
        level: e.level,
        target,
        label: describeGrantTarget(target, count),
        count,
        ...(e.grant.ignorePrerequisites !== undefined
          ? { ignorePrerequisites: e.grant.ignorePrerequisites }
          : {}),
        ...(e.grant.treatAs ? { treatAs: true } : {}),
        ...(e.grant.note ? { note: e.grant.note } : {}),
        ...(because ? { because } : {}),
        ...(def.sourceText ? { excerpt: def.sourceText } : {}),
        ...(target.kind === 'oneOf' && !because
          ? {
              options: resolveOneOfNames(def.ref, target, defs).filter(
                (name) =>
                  !takenKeys.some((k) => talentNameKeys(name).includes(k))
              ),
            }
          : {}),
      });

    // Um nome concedido: resolve no catálogo e marca o que a ficha já tinha.
    const pushGranted = (rawName: string) => {
      const found = opts.resolve?.(rawName);
      const name = found?.name ?? rawName;
      const keys = [...talentNameKeys(rawName), ...talentNameKeys(name)];
      const had = keys.some((k) => owned.has(k));
      for (const k of keys) owned.add(k);
      granted.push({
        name,
        ...(found ? { key: found.key } : {}),
        level: e.level,
        grantedBy,
        ...(e.grant.treatAs ? { treatAs: true } : {}),
        ...(e.grant.note ? { note: e.grant.note } : {}),
        ...(had ? { alreadyOwned: true } : {}),
        ...(opts.resolve && !found
          ? {
              offCatalog: true,
              ...(def.sourceText ? { excerpt: def.sourceText } : {}),
            }
          : {}),
      });
      return had;
    };

    if (e.target.kind === 'oneOf') {
      // Com a escolha gravada a concessão vira talento concedido (a ordem de
      // `emits` já é a de nível, então `owned` fica coerente). Uma escolha cuja
      // concessão não existe mais (origem trocada) é simplesmente ignorada.
      const mine = (sheet.grantPicks ?? []).filter(
        (p) => p.grant === pendingId
      );
      if (mine.length >= count) {
        for (const pick of mine.slice(0, count)) pushGranted(pick.name);
      } else {
        pushPending(e.target);
      }
      continue;
    }
    if (e.target.kind !== 'named') {
      pushPending(e.target);
      continue;
    }
    let anyOwned = false;
    for (const rawName of e.target.names) {
      anyOwned = pushGranted(rawName) || anyOwned;
    }
    // Já possuía e o texto traz alternativa: oferece a alternativa. Sem ela,
    // fica só a marca "já possuía" e nada é devolvido.
    if (anyOwned && e.grant.fallback) {
      pushPending(e.grant.fallback, 'already-owned');
    }
  }
  return { granted, pending };
}
