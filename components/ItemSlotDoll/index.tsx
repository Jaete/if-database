'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { ItemSlot } from '@/db/items/item.d';
import { SLOTS, SLOT_LABELS } from '@/lib/itemFormat';
import ItemSlotDollHandles from './handles';
import '@/styles/components/itemSlotDoll.scss';

interface IProps {
  value: ItemSlot[];
  onChange: (next: ItemSlot[]) => void;
  twoHanded: boolean;
  onTwoHandedChange: (next: boolean) => void;
  label: string;
}

// A forma do corpo: cabeça em cima, as mãos nos lados do torso. `null` é vão.
const DOLL: (ItemSlot | null)[] = [
  null,
  'head',
  null,
  'hand',
  'torso',
  'offhand',
  'accessory1',
  'legs',
  'accessory2',
  null,
  'feet',
  null,
];

const HANDS: ItemSlot[] = ['hand', 'offhand'];

/**
 * Os slots em que o item se equipa, num boneco. "Ocupa as duas mãos" liga
 * Mão e Mão secundária juntas e as mantém juntas.
 */
const ItemSlotDoll = ({
  value,
  onChange,
  twoHanded,
  onTwoHandedChange,
  label,
}: IProps) => {
  const handles = useCssHandles(ItemSlotDollHandles);

  const toggle = (slot: ItemSlot) => {
    const next = new Set(value);
    const turningOn = !next.has(slot);
    if (turningOn) next.add(slot);
    else next.delete(slot);
    if (twoHanded && HANDS.includes(slot)) {
      const other = HANDS.find((h) => h !== slot) as ItemSlot;
      if (turningOn) next.add(other);
      else next.delete(other);
    }
    onChange(SLOTS.filter((s) => next.has(s)));
  };

  const setTwoHanded = (on: boolean) => {
    onTwoHandedChange(on);
    if (on)
      onChange(SLOTS.filter((s) => value.includes(s) || HANDS.includes(s)));
  };

  return (
    <div className={handles.itemDollWrap}>
      <div className={handles.itemDoll} role="group" aria-label={label}>
        {DOLL.map((slot, index) =>
          slot ? (
            <button
              key={slot}
              type="button"
              className={`${handles.itemDollSlot}${
                twoHanded && HANDS.includes(slot)
                  ? ` ${applyModifiers(handles.itemDollSlot, 'linked')}`
                  : ''
              }`}
              aria-pressed={value.includes(slot)}
              onClick={() => toggle(slot)}
            >
              {SLOT_LABELS[slot]}
            </button>
          ) : (
            <span key={`gap-${index}`} aria-hidden="true" />
          )
        )}
      </div>
      <div className={handles.itemDollSide}>
        <label className={handles.itemDollToggle}>
          <input
            type="checkbox"
            checked={twoHanded}
            onChange={(event) => setTwoHanded(event.target.checked)}
          />
          <span aria-hidden="true" />
          Ocupa as duas mãos
        </label>
        <p className={handles.itemDollNote}>
          {twoHanded
            ? 'Equipado, bloqueia Mão e Mão secundária ao mesmo tempo. Escudos e uma segunda arma ficam indisponíveis.'
            : 'Ligue para armas como arcos, rifles e bastardas.'}
        </p>
        <p className={handles.itemDollNote}>
          Selecionados:{' '}
          {value.length
            ? value.map((s) => SLOT_LABELS[s]).join(', ')
            : 'nenhum (o item só fica no inventário)'}
          .
        </p>
      </div>
    </div>
  );
};

export default ItemSlotDoll;
