import type { IClassViewPower } from '@/lib/classView/types';
import type { ICreationKit } from '@/db/players/player.d';
import type { IKitTechniqueState } from '@/lib/levelUp';
import { DECLINED_GRANT } from '@/lib/creationKit';
import { ATTRIBUTE_LABELS } from '@/lib/levelUp';
import { isIdleChoice, narrowChoice } from '@/lib/kitDraft';
import type { WizardStepId } from '@/lib/creation';
import type { IKitCreationView } from '@/services/kitCreation.service';
import type { CreationPayload } from '../CreationContext';

/** Reading of what the server offers a class 2.0 at creation. */

type TClass = CreationPayload['context']['klass'];

/** `null` for a classic class and for a locked one. */
export const kitViewOf = (klass: TClass): IKitCreationView | null =>
  klass?.kit && !klass.kit.locked && klass.kit.techniques
    ? (klass.kit as IKitCreationView)
    : null;

/** A class 2.0 that does not cast has no spell step at all. */
export const skipsSpells = (klass: TClass | undefined) =>
  !!klass?.kit && !klass.caster;

export const techniquePowers = (view: IKitCreationView): IClassViewPower[] =>
  view.techniques.options.map((o) => o.power);

export const techniqueStates = (view: IKitCreationView): IKitTechniqueState[] =>
  view.techniques.options.map(({ power, ...state }) => ({
    ...state,
    powerId: power.id,
  }));

/** The stored picks that the class still has. */
export const heldTechniques = (
  view: IKitCreationView,
  picks: ICreationKit | undefined
) =>
  (picks?.techniques ?? []).filter((t) =>
    view.techniques.options.some((o) => o.power.id === t.powerId)
  );

export const techniqueName = (
  view: IKitCreationView,
  pick: { powerId: string; option?: string }
) => {
  const found = view.techniques.options.find(
    (o) => o.power.id === pick.powerId
  );
  const name = found?.power.name ?? pick.powerId;
  if (!pick.option) return name;
  const option = found?.options?.find((o) => o.id === pick.option);
  return `${name}: ${option?.name.split(' / ')[0] ?? pick.option}`;
};

export const choiceValues = (picks: ICreationKit | undefined) => {
  const out: Record<string, string[]> = {};
  for (const { setId, optionId } of picks?.choices ?? []) {
    out[setId] = [...(out[setId] ?? []), optionId];
  }
  return out;
};

export const chosenItem = (
  view: IKitCreationView,
  picks: ICreationKit | undefined,
  grantId: string
) =>
  view.equipment.grants
    .find((g) => g.id === grantId)
    ?.options.find((o) => o.itemId === picks?.equipment?.[grantId]);

/** The by-name alternative taken instead of a grant's item. */
export const chosenByName = (
  view: IKitCreationView,
  picks: ICreationKit | undefined,
  grantId: string
) =>
  view.equipment.grants
    .find((g) => g.id === grantId)
    ?.byName.find((name) => name === picks?.equipment?.[grantId]);

/** The option taken in an extra choice, while the class still offers it. */
export const chosenExtra = (
  view: IKitCreationView,
  picks: ICreationKit | undefined,
  choiceId: string
) =>
  view.equipment.extraChoices
    .find((c) => c.id === choiceId)
    ?.options.find((o) => o === picks?.extraChoices?.[choiceId]);

/** Whether the player declined an optional grant. */
export const declinedGrant = (
  view: IKitCreationView,
  picks: ICreationKit | undefined,
  grantId: string
) =>
  picks?.equipment?.[grantId] === DECLINED_GRANT &&
  !!view.equipment.grants.find((g) => g.id === grantId)?.optional;

export interface IKitRow {
  label: string;
  value: string;
  step: WizardStepId;
}

/** What the reviews show of the level 1 picks; empty values are open ones. */
export function kitRows(
  view: IKitCreationView,
  picks: ICreationKit | undefined
): IKitRow[] {
  const values = choiceValues(picks);
  const saves = [...view.savingThrows.fixed];
  const chosen = view.savingThrows.choose.find((k) => k === picks?.saveChoice);
  if (chosen) saves.push(chosen);
  // A set within another may ask nothing (a single favorite weapon).
  const asked = view.choices.filter(
    (c) =>
      !!values[c.setId]?.length ||
      !isIdleChoice(narrowChoice({ ...c, missing: c.due, chosen: [] }, values))
  );
  const sets = asked.map(
    (c): IKitRow => ({
      label: c.name,
      value: (values[c.setId] ?? [])
        .map(
          (v) => c.options.find((o) => o.id === v)?.name.split(' / ')[0] ?? v
        )
        .join(', '),
      step: 'nivel1',
    })
  );
  const items = view.equipment.grants.flatMap(
    (g) =>
      chosenItem(view, picks, g.id)?.name ??
      chosenByName(view, picks, g.id) ??
      []
  );
  return [
    ...sets,
    {
      label: 'Salvaguardas',
      value: saves.map((k) => ATTRIBUTE_LABELS[k][1]).join(' e '),
      step: 'nivel1',
    },
    {
      label: 'Técnicas',
      value: (picks?.techniques ?? [])
        .map((t) => techniqueName(view, t))
        .join(', '),
      step: 'tecnicas',
    },
    {
      label: 'Equipamento inicial',
      value: [
        ...items,
        ...view.equipment.extras,
        ...view.equipment.extraChoices.flatMap(
          (c) => chosenExtra(view, picks, c.id) ?? []
        ),
      ].join(', '),
      step: 'equipamento',
    },
  ];
}
