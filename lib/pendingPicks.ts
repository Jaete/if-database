// Escolhas PENDENTES da ficha: as que abriram num nível já alcançado e nunca
// foram respondidas (a ficha passou do nível antes de a escolha existir, ou o
// dono deixou para depois). Puro, sem banco e sem React: o servidor valida com
// estas funções e a tela só as espelha.
//
// A resposta gravada tem o MESMO formato do selo (`grantPicks` e `featurePicks`
// da ficha, com o `level` em que a origem foi alcançada), então a derivação dos
// talentos concedidos e o painel de habilidades leem tudo sem mudança.

import type { IClassFeature, IClassLevel } from '../db/classes/class.d';
import { featureKey } from '../db/l10n/classes';
import type { IFeaturePick, IPlanFeaturePick, IPlanGrant } from './levelUp';

/** "Aura do medo (escolha 2)" → "Aura do medo": o parêntese é anotação da tabela. */
export const cleanFeatureName = (raw: string) =>
  raw.replace(/\s*\((?:escolha|escolher)[^)]*\)/i, '').trim();

/** O motivo mínimo (em caracteres) de a staff escolher uma opção travada. */
export const LOCKED_REASON_MIN = 5;

/** Uma característica com `choice` já ganha e ainda sem resposta. */
export interface IPendingFeaturePick extends IPlanFeaturePick {
  /** O nível em que a característica foi alcançada: é o `level` da resposta. */
  level: number;
}

export interface IFeaturePickSheet {
  /** O nível da ficha (selado). */
  level: number;
  /** As respostas gravadas. */
  featurePicks?: readonly IFeaturePick[];
}

export interface IFeaturePickClass {
  levels?: readonly IClassLevel[];
  features?: readonly IClassFeature[];
}

/**
 * Quais características com `choice` a ficha já ganhou e ainda não respondeu.
 *
 * Ganha-se a característica quando o nome dela está numa célula de UMA opção só
 * da tabela de um nível até o da ficha, com o mesmo casamento por `featureKey`
 * que o plano de subida usa. Está respondida quando há uma escolha gravada com
 * a mesma `feature` E o mesmo `level`: uma característica que reaparece num nível
 * mais alto pede a escolha de novo, como o selo faz. Na ordem dos níveis.
 */
export function derivePendingFeaturePicks(
  sheet: IFeaturePickSheet,
  klass: IFeaturePickClass | null
): IPendingFeaturePick[] {
  if (!klass) return [];
  const withChoice = new Map(
    (klass.features ?? [])
      .filter((f) => f.choice)
      .map((f) => [featureKey(f.name), f] as const)
  );
  if (withChoice.size === 0) return [];
  const answered = new Set(
    (sheet.featurePicks ?? []).map((p) => `${p.feature}@${Number(p.level)}`)
  );
  const out: IPendingFeaturePick[] = [];
  const rows = [...(klass.levels ?? [])]
    .filter((r) => r.level <= sheet.level)
    .sort((a, b) => a.level - b.level);
  for (const row of rows) {
    const seenInRow = new Set<string>();
    for (const grant of row.grants ?? []) {
      if (grant.options.length !== 1) continue;
      const [option] = grant.options;
      if (option.requiresPrerequisite) continue;
      const key = featureKey(cleanFeatureName(option.name));
      const feature = withChoice.get(key);
      if (!feature?.choice || seenInRow.has(key)) continue;
      seenInRow.add(key);
      if (answered.has(`${key}@${row.level}`)) continue;
      out.push({
        feature: key,
        name: feature.name,
        description: feature.description ?? '',
        label: feature.choice.label,
        options: feature.choice.options ?? [],
        freeText: feature.choice.freeText === true,
        level: row.level,
      });
    }
  }
  return out;
}

export type GrantNamesCheck =
  | { ok: true; locked: string[] }
  | { ok: false; reason: 'count' }
  | { ok: false; reason: 'invalid'; name: string };

/**
 * Confere os nomes escolhidos numa concessão `oneOf`: exatamente `need`, todos
 * entre as opções da concessão, sem repetir. Opção travada (pré-requisito não
 * cumprido) só passa com `allowLocked` (a staff) e vem em `locked`, para quem
 * chama exigir o motivo da auditoria. Usada pelo selo da subida e pela escolha
 * pendente: a regra é uma só.
 */
export function checkGrantNames(
  plan: Pick<IPlanGrant, 'need' | 'options'>,
  names: readonly string[],
  allowLocked: boolean
): GrantNamesCheck {
  if (names.length !== plan.need) return { ok: false, reason: 'count' };
  const seen = new Set<string>();
  const locked: string[] = [];
  for (const name of names) {
    const option = plan.options.find((o) => o.name === name);
    if (!option || seen.has(name) || !(option.ok || allowLocked)) {
      return { ok: false, reason: 'invalid', name };
    }
    if (!option.ok) locked.push(name);
    seen.add(name);
  }
  return { ok: true, locked };
}
