'use client';

import type { IPublicPlayer } from '@/db/players/publicFields';
import type { IKitSheetCasting } from '@/lib/classRules/sheetView';
import { castingNumbersOf } from '@/lib/classRules/casting';
import { ATTRIBUTE_LABELS } from '@/lib/levelUp';
import { formatModifier, modifierOf, type AttributeKey } from '@/lib/stats';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import EditableText from '../../EditableText';
import { useEditing } from '../../EditingContext';
import { ATTRIBUTES, DASH } from '../../sheetData';
import { SC } from '../../kitSpellsModel';
import KitSpellsHandles from '../../kitSpellsHandles';

interface IProps {
  casting: IKitSheetCasting;
  player: IPublicPlayer;
}

/** Casting attribute, DC, magic attack and the Mana the spells are paid with. */
const Cast = ({ casting, player }: IProps) => {
  const handles = useCssHandles(KitSpellsHandles);
  const { editable, value } = useEditing();

  const modifierFor = (key: AttributeKey) => {
    const mod = value(`playerStats.${key}.modifier`);
    if (typeof mod === 'number') return mod;
    const flat = value(`stats.${key}`);
    return typeof flat === 'number' ? modifierOf(flat) : undefined;
  };
  const override = (name: string) => {
    const n = value(`${SC}.${name}`);
    return typeof n === 'number' ? n : undefined;
  };
  const pb = value('proficiencyBonus');
  const nums = castingNumbersOf(
    {
      ...casting,
      proficiency: typeof pb === 'number' ? pb : casting.proficiency,
    },
    {
      castAbility: value(`${SC}.castAbility`) as string | undefined,
      castDC: override('castDC'),
      castAttack: override('castAttack'),
    },
    modifierFor
  );
  const [abbr, name] = ATTRIBUTE_LABELS[nums.key];
  const mod =
    nums.modifier === undefined ? '' : ` ${formatModifier(nums.modifier)}`;
  const prof =
    nums.proficiency === undefined ? '' : `prof. ${nums.proficiency}`;
  const current = value('mana.current') ?? player.mana?.current;
  const max = value('mana.max') ?? player.mana?.max;

  const cell = (
    key: string,
    content: React.ReactNode,
    note?: string,
    word = false
  ) => (
    <div className={handles.ksCastCell}>
      <span className={handles.ksCastKey}>{key}</span>
      <b
        className={`${handles.ksCastValue}${
          word ? ` ${applyModifiers(handles.ksCastValue, 'text')}` : ''
        }`}
      >
        {content}
      </b>
      {note && <em className={handles.ksCastNote}>{note}</em>}
    </div>
  );

  return (
    <div className={handles.ksCast}>
      {cell(
        'Atributo',
        <EditableText
          path={`${SC}.castAbility`}
          label="Atributo de conjuração"
          placeholder={name}
          options={[
            {
              value: '',
              label: `Pela regra (${casting.attribute.toUpperCase()})`,
            },
            ...ATTRIBUTES.map((a) => ({ value: a.label, label: a.label })),
          ]}
        >
          {name}
        </EditableText>,
        `${abbr}${mod}`,
        true
      )}
      {cell(
        'CD das magias',
        <EditableText
          path={`${SC}.castDC`}
          label="CD das magias"
          as="number"
          placeholder={String(nums.dc ?? DASH)}
        >
          {nums.dc ?? DASH}
        </EditableText>,
        override('castDC') !== undefined
          ? 'Definida pela staff'
          : `8 + ${prof} + ${abbr}${mod}`
      )}
      {cell(
        'Ataque mágico',
        <EditableText
          path={`${SC}.castAttack`}
          label="Ataque mágico"
          as="number"
          placeholder={
            nums.attack === undefined ? DASH : formatModifier(nums.attack)
          }
        >
          {nums.attack === undefined ? DASH : formatModifier(nums.attack)}
        </EditableText>,
        override('castAttack') !== undefined
          ? 'Definido pela staff'
          : `${prof} + ${abbr}${mod}`
      )}
      {(player.mana || editable) &&
        cell(
          'Mana',
          <>
            <EditableText path="mana.current" label="Mana atual" as="number">
              {current ?? DASH}
            </EditableText>
            <small> / {max ?? DASH}</small>
          </>
        )}
    </div>
  );
};

export default Cast;
