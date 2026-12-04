'use client';

import { useEffect, useRef, useState } from 'react';
import { modifierOf } from '@/lib/stats';
import { sheetSounds } from '@/lib/sheetSounds';
import { featureKey } from '@/db/l10n/classes';
import {
  ATTRIBUTE_KEYS,
  hpGainOf,
  normalizeFeaturePick,
  type ILevelPlan,
  type ISealChoices,
} from '@/lib/levelUp';
import type { AttributeKey } from '@/lib/stats';

export type StepId =
  | 'ganhos'
  | 'carac'
  | 'arquetipo'
  | 'ramo'
  | 'talento'
  | 'marco'
  | 'truques'
  | 'magias'
  | 'vida'
  | 'revisao'
  // Uma lista de escolha da classe com escolhas neste nível: `cat:<slug>`.
  | `cat:${string}`
  // Uma concessão de talento com escolha (`oneOf`) deste nível: `grant:<id>`.
  | `grant:${string}`
  // Uma característica com escolha (`choice`) deste nível: `feat:<featureKey>`.
  | `feat:${string}`;

export interface IStep {
  id: StepId;
  title: string;
  required: boolean;
}

export interface IDraft {
  features: (string | null)[];
  archetypeSlug: string | null;
  archetypeFeatures: string[];
  classTalentKeys: string[];
  /** A vaga "Habilidade de Arquétipo ou Talento": o ramo e o item dele. */
  branchUse: 'archetype' | 'talent' | null;
  branchFeature: string | null;
  branchTalent: string | null;
  milestoneUse: 'attribute' | 'talent';
  points: Partial<Record<AttributeKey, number>>;
  milestoneTalent: string | null;
  spellIds: string[];
  cantripIds: string[];
  /** Itens escolhidos em cada lista da classe, por slug da lista. */
  catalogPicks: Record<string, string[]>;
  /** Talentos escolhidos no lugar de um item (`orTalent`), por slug da lista. */
  catalogTalents: Record<string, string[]>;
  /** Nomes escolhidos em cada concessão de talento, por `IPlanGrant.id`. */
  grantPicks: Record<string, string[]>;
  /** A resposta de cada característica com escolha, por `featureKey`. */
  featurePicks: Record<string, string>;
  hpMode: 'fixed' | 'roll' | 'manual' | null;
  manualHp: string;
  seenGains: boolean;
}

/** Os passos saem do plano do nível: só aparece o que a tabela da classe pede. */
/** O arquétipo que vale agora: o que este nível escolhe, ou o que a ficha já tem. */
const archetypeNow = (plan: ILevelPlan, d: IDraft | null) =>
  plan.archetype?.pickSlug
    ? (d?.archetypeSlug ?? null)
    : (plan.archetypeSlug ?? plan.archetype?.currentSlug ?? null);

/** As habilidades de arquétipo que valem agora: as da ficha, as deste nível e o ramo. */
const featuresNow = (plan: ILevelPlan, d: IDraft | null) =>
  new Set(
    [
      ...plan.archetypeFeaturesOwned,
      ...(d?.archetypeFeatures ?? []),
      ...(d?.branchUse === 'archetype' && d.branchFeature
        ? [d.branchFeature]
        : []),
    ].map(featureKey)
  );

/**
 * As listas de escolha com escolhas a fazer (as que exigem arquétipo ou
 * habilidade de arquétipo só com eles). Mudar o arquétipo, a habilidade ou o
 * ramo tira a lista daqui, e as escolhas dela deixam de valer (o payload e o
 * resumo só leem as listas ativas).
 */
export const activeCatalogs = (plan: ILevelPlan, d: IDraft | null) => {
  const feats = featuresNow(plan, d);
  return plan.catalogPicks.filter(
    (c) =>
      c.need > 0 &&
      (!c.requiresArchetype || c.requiresArchetype === archetypeNow(plan, d)) &&
      (!c.requiresFeature || feats.has(featureKey(c.requiresFeature)))
  );
};

/** Todos os talentos escolhidos em listas, de qualquer lista (ou menos uma). */
export const listTalentKeys = (d: IDraft, exceptSlug?: string): string[] =>
  Object.entries(d.catalogTalents ?? {}).flatMap(([slug, keys]) =>
    slug === exceptSlug ? [] : keys
  );

/** Quantas vagas da lista já têm resposta: itens mais talentos. */
export const catalogPickedCount = (d: IDraft, slug: string) =>
  (d.catalogPicks[slug] ?? []).length + (d.catalogTalents?.[slug] ?? []).length;

/**
 * Os talentos que a vaga da lista aceita agora: o escopo da lista, sem o que
 * já entra por classKeys, marco, ramo ou outra lista (os outros passos tiram
 * os da lista pelo mesmo motivo). Vazio se a lista não aceita talento.
 */
export const catalogTalentPool = (
  plan: ILevelPlan,
  d: IDraft,
  cat: ILevelPlan['catalogPicks'][number]
) => {
  if (!cat.orTalent) return [];
  const used = new Set<string>([
    ...d.classTalentKeys,
    ...(plan.milestone && d.milestoneUse === 'talent' && d.milestoneTalent
      ? [d.milestoneTalent]
      : []),
    ...(plan.branch && d.branchUse === 'talent' && d.branchTalent
      ? [d.branchTalent]
      : []),
    ...listTalentKeys(d, cat.slug),
  ]);
  return plan.talentOptions
    .filter(
      (t) =>
        (cat.orTalent === 'any' || t.scope === 'class') &&
        (t.stackable || !used.has(t.key))
    )
    .sort((a, b) => Number(b.ok) - Number(a.ok));
};

export function stepsOf(plan: ILevelPlan, d: IDraft | null = null): IStep[] {
  const steps: IStep[] = [{ id: 'ganhos', title: 'Ganhos', required: false }];
  if (plan.featureChoices.length > 0) {
    steps.push({ id: 'carac', title: 'Característica', required: true });
  }
  if (plan.archetype) {
    steps.push({ id: 'arquetipo', title: 'Arquétipo', required: true });
  }
  if (plan.branch) {
    steps.push({ id: 'ramo', title: 'Arquétipo ou talento', required: true });
  }
  const classTalents = plan.talentOptions.some(
    (t) => t.scope === 'class' && t.ok
  );
  if (plan.classTalentSlots > 0 && classTalents) {
    steps.push({ id: 'talento', title: 'Talento', required: true });
  }
  if (plan.milestone)
    steps.push({ id: 'marco', title: 'Atributos', required: true });
  if (plan.cantrips.need > 0) {
    steps.push({ id: 'truques', title: 'Truques', required: true });
  }
  if (plan.spells.adds.length > 0) {
    steps.push({
      id: 'magias',
      title: 'Magias',
      required: plan.spells.need > 0,
    });
  }
  for (const c of activeCatalogs(plan, d)) {
    steps.push({ id: `cat:${c.slug}`, title: c.name, required: true });
  }
  for (const g of plan.grantPicks) {
    steps.push({ id: `grant:${g.id}`, title: g.origin, required: true });
  }
  for (const f of plan.featurePicks) {
    steps.push({ id: `feat:${f.feature}`, title: f.label, required: true });
  }
  steps.push({ id: 'vida', title: 'Vida', required: true });
  steps.push({ id: 'revisao', title: 'Revisão', required: false });
  return steps;
}

const archetypePool = (
  plan: ILevelPlan,
  slug: string | null,
  branchFeature: string | null = null
) => {
  const a = plan.archetype;
  if (!a) return [];
  const chosen = a.archetypes.find(
    (x) => x.slug === (a.pickSlug ? slug : a.currentSlug)
  );
  return (chosen?.features ?? []).filter(
    (f) => !a.taken.includes(f.name) && f.name !== branchFeature
  );
};

export const pointsSum = (d: IDraft) =>
  Object.values(d.points).reduce<number>((s, v) => s + (v ?? 0), 0);

/** O modificador de CON depois dos pontos deste nível: vale só para a vida dele. */
export const conModOf = (plan: ILevelPlan, d: IDraft) =>
  modifierOf(
    plan.attributes.con.total +
      (plan.milestone && d.milestoneUse === 'attribute'
        ? (d.points.con ?? 0)
        : 0)
  );

export const hpBaseOf = (plan: ILevelPlan, d: IDraft): number | null => {
  if (d.hpMode === 'roll') return plan.hp.roll?.result ?? null;
  if (d.hpMode === 'fixed') return plan.hp.fixed;
  return null;
};

export const hpGainFor = (plan: ILevelPlan, d: IDraft): number | null => {
  if (plan.hp.mode === 'manual') {
    // Sem dado: o valor informado é o ganho do nível.
    const v = Number(d.manualHp);
    return Number.isInteger(v) && v > 0 ? v : null;
  }
  const base = hpBaseOf(plan, d);
  return base === null ? null : hpGainOf(base, conModOf(plan, d));
};

export function stepDone(plan: ILevelPlan, d: IDraft, id: StepId): boolean {
  switch (id) {
    case 'ganhos':
      return d.seenGains;
    case 'carac':
      return d.features.every(Boolean);
    case 'arquetipo': {
      const a = plan.archetype!;
      if (a.pickSlug && !d.archetypeSlug) return false;
      const want = Math.min(
        a.featureSlots,
        archetypePool(plan, d.archetypeSlug, d.branchFeature).length
      );
      return d.archetypeFeatures.length === want;
    }
    case 'ramo':
      return d.branchUse === 'archetype'
        ? !!d.branchFeature
        : d.branchUse === 'talent' && !!d.branchTalent;
    case 'talento':
      return d.classTalentKeys.length === plan.classTalentSlots;
    case 'marco':
      return d.milestoneUse === 'attribute'
        ? pointsSum(d) === 2
        : !!d.milestoneTalent;
    case 'truques':
      return d.cantripIds.length === plan.cantrips.need;
    case 'magias':
      return d.spellIds.length === plan.spells.need;
    case 'vida':
      return hpGainFor(plan, d) !== null;
    default: {
      if (id.startsWith('cat:')) {
        const cat = plan.catalogPicks.find((c) => `cat:${c.slug}` === id);
        return !!cat && catalogPickedCount(d, cat.slug) === cat.need;
      }
      if (id.startsWith('grant:')) {
        const grant = plan.grantPicks.find((g) => `grant:${g.id}` === id);
        return !!grant && (d.grantPicks[grant.id] ?? []).length === grant.need;
      }
      if (id.startsWith('feat:')) {
        const item = plan.featurePicks.find((f) => `feat:${f.feature}` === id);
        return (
          !!item &&
          normalizeFeaturePick(item, d.featurePicks[item.feature]) !== null
        );
      }
      return false;
    }
  }
}

export function buildChoices(plan: ILevelPlan, d: IDraft): ISealChoices {
  const points: Partial<Record<AttributeKey, number>> = {};
  for (const key of ATTRIBUTE_KEYS)
    if (d.points[key]) points[key] = d.points[key];
  return {
    features: d.features.filter((f): f is string => !!f),
    archetypeSlug: plan.archetype?.pickSlug
      ? (d.archetypeSlug ?? undefined)
      : undefined,
    archetypeFeatures: plan.archetype ? d.archetypeFeatures : [],
    classTalentKeys: d.classTalentKeys,
    branch: plan.branch
      ? d.branchUse === 'archetype'
        ? { use: 'archetype', feature: d.branchFeature ?? '' }
        : { use: 'talent', talentKey: d.branchTalent ?? '' }
      : undefined,
    milestone: plan.milestone
      ? d.milestoneUse === 'attribute'
        ? { use: 'attribute', points }
        : { use: 'talent', talentKey: d.milestoneTalent ?? '' }
      : undefined,
    spellIds: d.spellIds,
    cantripIds: d.cantripIds,
    catalogPicks: activeCatalogs(plan, d).flatMap((c) =>
      (d.catalogPicks[c.slug] ?? []).map((item) => ({ catalog: c.slug, item }))
    ),
    catalogTalents: activeCatalogs(plan, d)
      .filter((c) => c.orTalent)
      .flatMap((c) =>
        (d.catalogTalents[c.slug] ?? []).map((talentKey) => ({
          catalog: c.slug,
          talentKey,
        }))
      ),
    grantPicks: plan.grantPicks.flatMap((g) =>
      (d.grantPicks[g.id] ?? []).map((name) => ({ grant: g.id, name }))
    ),
    featurePicks: plan.featurePicks.map((f) => ({
      feature: f.feature,
      value: (d.featurePicks[f.feature] ?? '').trim(),
    })),
    hp:
      plan.hp.mode === 'manual'
        ? { mode: 'manual', manual: Number(d.manualHp) }
        : { mode: d.hpMode === 'roll' ? 'roll' : 'fixed' },
  };
}

function initialDraft(plan: ILevelPlan, saved: Partial<IDraft> | null): IDraft {
  const base: IDraft = {
    features: plan.featureChoices.map(() => null),
    archetypeSlug: null,
    archetypeFeatures: [],
    classTalentKeys: [],
    branchUse: plan.branch && !plan.branch.archetype.ok ? 'talent' : null,
    branchFeature: null,
    branchTalent: null,
    milestoneUse: 'attribute',
    points: {},
    milestoneTalent: null,
    spellIds: [],
    cantripIds: [],
    catalogPicks: {},
    catalogTalents: {},
    grantPicks: {},
    featurePicks: {},
    hpMode: null,
    manualHp: '',
    seenGains: false,
    ...(saved ?? {}),
  };
  const sealed = plan.sealed?.choices;
  if (sealed) {
    base.features = plan.featureChoices.map(
      (_, i) => sealed.features[i] ?? null
    );
    base.archetypeSlug = sealed.archetypeSlug ?? null;
    base.archetypeFeatures = sealed.archetypeFeatures ?? [];
    base.classTalentKeys = sealed.classTalentKeys ?? [];
    if (sealed.branch?.use === 'archetype') {
      base.branchUse = 'archetype';
      base.branchFeature = sealed.branch.feature;
    } else if (sealed.branch?.use === 'talent') {
      base.branchUse = 'talent';
      base.branchTalent = sealed.branch.talentKey;
    }
    if (sealed.milestone?.use === 'talent') {
      base.milestoneUse = 'talent';
      base.milestoneTalent = sealed.milestone.talentKey;
    } else if (sealed.milestone?.use === 'attribute') {
      base.points = sealed.milestone.points;
    }
    base.spellIds = sealed.spellIds ?? [];
    base.cantripIds = sealed.cantripIds ?? [];
    base.catalogPicks = {};
    for (const pick of sealed.catalogPicks ?? []) {
      (base.catalogPicks[pick.catalog] ??= []).push(pick.item);
    }
    base.catalogTalents = {};
    for (const pick of sealed.catalogTalents ?? []) {
      (base.catalogTalents[pick.catalog] ??= []).push(pick.talentKey);
    }
    base.grantPicks = {};
    for (const pick of sealed.grantPicks ?? []) {
      (base.grantPicks[pick.grant] ??= []).push(pick.name);
    }
    base.featurePicks = {};
    for (const pick of sealed.featurePicks ?? []) {
      base.featurePicks[pick.feature] = pick.value;
    }
    base.hpMode = sealed.hp.mode;
    base.manualHp = sealed.hp.manual ? String(sealed.hp.manual) : '';
    base.seenGains = true;
  }
  // A rolagem gravada vale sempre: recarregar a página não a refaz.
  if (plan.hp.roll) base.hpMode = 'roll';
  if (base.hpMode === 'roll' && !plan.hp.roll) base.hpMode = null;
  return base;
}

const draftKey = (plan: ILevelPlan, playerId: string) =>
  `ifdb-levelup-draft:${playerId}:${plan.level}`;

/**
 * O rascunho do nível: só local. O que vai para o servidor antes do selo é a
 * rolagem de vida, e nada além dela. Sai da tela, o rascunho fica no
 * navegador; no selo, ele é apagado.
 */
export function useLevelDraft(
  plan: ILevelPlan,
  playerId: string,
  editing: boolean
) {
  const [draft, setDraft] = useState<IDraft>(() => {
    let saved: Partial<IDraft> | null = null;
    if (!editing) {
      try {
        const raw = localStorage.getItem(draftKey(plan, playerId));
        saved = raw ? (JSON.parse(raw) as Partial<IDraft>) : null;
      } catch {
        saved = null;
      }
    }
    return initialDraft(plan, saved);
  });

  useEffect(() => {
    if (editing) return;
    try {
      localStorage.setItem(draftKey(plan, playerId), JSON.stringify(draft));
    } catch {
      // Sem armazenamento: o rascunho vale só enquanto a tela está aberta.
    }
  }, [draft, plan, playerId, editing]);

  const clear = () => {
    try {
      localStorage.removeItem(draftKey(plan, playerId));
    } catch {
      // Nada a limpar.
    }
  };

  const steps = stepsOf(plan, draft);
  const required = steps.filter((s) => s.required);
  const doneCount = required.filter((s) => stepDone(plan, draft, s.id)).length;

  // Um passo que ganha ✓ toca o alaúde (dedilhado em quinta).
  const prev = useRef(doneCount);
  useEffect(() => {
    if (doneCount > prev.current) sheetSounds.play('lute');
    prev.current = doneCount;
  }, [doneCount]);

  const patch = (next: Partial<IDraft>) => setDraft((d) => ({ ...d, ...next }));

  // Marca/desmarca um talento numa vaga de lista. Marcar respeita o total da
  // lista (itens + talentos <= need) e a repetição entre listas; com need === 1
  // troca a escolha atual em vez de recusar.
  const toggleCatalogTalent = (slug: string, talentKey: string) =>
    setDraft((d) => {
      const cat = plan.catalogPicks.find((c) => c.slug === slug);
      if (!cat?.orTalent) return d;
      const mine = d.catalogTalents[slug] ?? [];
      if (mine.includes(talentKey)) {
        return {
          ...d,
          catalogTalents: {
            ...d.catalogTalents,
            [slug]: mine.filter((k) => k !== talentKey),
          },
        };
      }
      if (!catalogTalentPool(plan, d, cat).some((t) => t.key === talentKey)) {
        return d;
      }
      // Com uma vaga só, marcar outro talento troca a escolha (a tela já
      // confirmou com o jogador): o item da lista sai junto.
      if (cat.need === 1 && catalogPickedCount(d, slug) >= 1) {
        return {
          ...d,
          catalogPicks: { ...d.catalogPicks, [slug]: [] },
          catalogTalents: { ...d.catalogTalents, [slug]: [talentKey] },
        };
      }
      if (catalogPickedCount(d, slug) >= cat.need) return d;
      return {
        ...d,
        catalogTalents: { ...d.catalogTalents, [slug]: [...mine, talentKey] },
      };
    });
  return {
    draft,
    patch,
    toggleCatalogTalent,
    steps,
    required,
    doneCount,
    clear,
    allDone: doneCount === required.length,
  };
}
