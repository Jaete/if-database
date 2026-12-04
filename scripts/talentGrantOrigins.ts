/**
 * As origens de concessão de talento (texto de talento de classe, característica,
 * habilidade de arquétipo, item de lista, talento geral e traço de raça), cada
 * uma com a ref estável e o texto. Compartilhado pela prévia (só leitura) e pelo
 * `applyTalentGrants`. Só lê objetos já carregados: não toca no banco.
 */
import type ICharacterClass from '../db/classes/class.d';
import type { IClassFeature } from '../db/classes/class.d';
import type ITalentDoc from '../db/talents/talent.d';
import { classSlug as slugOf } from '../db/l10n/classes';
import { archetypeFeatureLevel } from '../lib/archetypeFeatureLevel';
import {
  archSourceRef,
  catalogSourceRef,
  featureSourceRef,
  generalSourceRef,
  talentSourceRef,
} from '../lib/talentGrants';
import type { OriginKind } from '../lib/talentGrantParse';
import { talentNameKey } from '../lib/talentLock';
import { classTalentOptions } from '../services/talentCatalog';

export interface IRaceTraitDoc {
  name?: string;
  description?: string;
}
export interface IRaceDoc {
  name: string;
  slug: string;
  traits?: IRaceTraitDoc[];
  subraces?: { name: string; slug: string; traits?: IRaceTraitDoc[] }[];
}

/** Uma origem com texto, pronta para o leitor. */
export interface IOrigin {
  ref: string;
  kind: OriginKind;
  /** Rótulo legível do tipo. */
  kindLabel: string;
  name: string;
  /** Classe dona (nome), ou "Geral" / "Raça". */
  owner: string;
  classSlug?: string;
  level?: number;
  text: string;
}

export const KIND_LABEL: Record<OriginKind, string> = {
  talent: 'talento de classe',
  feature: 'característica de classe',
  arch: 'característica de arquétipo',
  cat: 'item de lista de escolha',
  general: 'talento geral',
  race: 'característica de raça',
};

export function buildOrigins(
  classes: ICharacterClass[],
  general: ITalentDoc[],
  races: IRaceDoc[]
): IOrigin[] {
  const origins: IOrigin[] = [];
  const featureLevelOf = (c: ICharacterClass, f: IClassFeature) => {
    if (typeof f.level === 'number' && f.level > 0) return f.level;
    const key = talentNameKey(f.name);
    const row = (c.levels ?? []).find((l) =>
      (l.features ?? []).some((n) => talentNameKey(n) === key)
    );
    return row?.level;
  };
  for (const c of classes) {
    const options = classTalentOptions(c);
    (c.talents ?? []).forEach((t, i) => {
      const text = [t.description, t.requirement && `Requer ${t.requirement}`]
        .filter(Boolean)
        .join('\n');
      if (!text) return;
      origins.push({
        ref: talentSourceRef(
          c.slug,
          options[i]?.key.split(':')[1] ?? slugOf(t.name)
        ),
        kind: 'talent',
        kindLabel: KIND_LABEL.talent,
        name: t.name,
        owner: c.name,
        classSlug: c.slug,
        level: t.level,
        text,
      });
    });
    for (const f of c.features ?? []) {
      if (!f.description) continue;
      origins.push({
        ref: featureSourceRef(c.slug, slugOf(f.name)),
        kind: 'feature',
        kindLabel: KIND_LABEL.feature,
        name: f.name,
        owner: c.name,
        classSlug: c.slug,
        level: featureLevelOf(c, f),
        text: f.description,
      });
    }
    for (const a of c.archetypes ?? []) {
      for (const f of a.features ?? []) {
        if (!f.description) continue;
        origins.push({
          ref: archSourceRef(c.slug, a.slug, slugOf(f.name)),
          kind: 'arch',
          kindLabel: KIND_LABEL.arch,
          name: `${a.name} / ${f.name}`,
          owner: c.name,
          classSlug: c.slug,
          level: archetypeFeatureLevel(f) ?? undefined,
          text: f.description,
        });
      }
    }
    for (const k of c.catalogs ?? []) {
      for (const item of k.items ?? []) {
        if (!item.description) continue;
        origins.push({
          ref: catalogSourceRef(c.slug, k.slug, slugOf(item.name)),
          kind: 'cat',
          kindLabel: KIND_LABEL.cat,
          name: `${k.name} / ${item.name}`,
          owner: c.name,
          classSlug: c.slug,
          text: item.description,
        });
      }
    }
  }
  for (const t of general) {
    const text = [t.benefit, t.special, t.description]
      .filter(Boolean)
      .join('\n');
    if (!text) continue;
    origins.push({
      ref: generalSourceRef(t.slug),
      kind: 'general',
      kindLabel: KIND_LABEL.general,
      name: `${t.name} (${t.category ?? '—'})`,
      owner: 'Talentos gerais',
      text,
    });
  }
  for (const r of races) {
    const traits: { label: string; slug: string; trait: IRaceTraitDoc }[] = [
      ...(r.traits ?? []).map((t) => ({
        label: r.name,
        slug: r.slug,
        trait: t,
      })),
      ...(r.subraces ?? []).flatMap((s) =>
        (s.traits ?? []).map((t) => ({
          label: `${r.name} / ${s.name}`,
          slug: `${r.slug}/${s.slug}`,
          trait: t,
        }))
      ),
    ];
    for (const { label, slug, trait } of traits) {
      if (!trait.description) continue;
      origins.push({
        ref: `race:${slug}:${slugOf(trait.name ?? 'traco')}`,
        kind: 'race',
        kindLabel: KIND_LABEL.race,
        name: `${label} / ${trait.name ?? '—'}`,
        owner: 'Raças',
        text: trait.description,
      });
    }
  }
  return origins;
}
