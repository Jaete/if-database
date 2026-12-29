'use client';

import type { ILevelPerk, PerkType } from '@/db/monsters/monster';
import { useCssHandles } from '@/hooks/useCssHandles';
import AreaInput from '../../AreaInput';
import { put } from '../../draft';
import SelectInput from '../../SelectInput';
import SignedInput from '../../SignedInput';
import TextInput from '../../TextInput';
import PerkFieldsHandles from './handles';

const TYPES: [PerkType, string][] = [
  ['habilidade', 'Habilidade'],
  ['acao', 'Ação'],
  ['atributo', 'Atributo'],
  ['classe', 'Classe'],
];

const ATTRIBUTES: [string, string][] = [
  ['', 'Nenhum'],
  ['str', 'FOR'],
  ['dex', 'DES'],
  ['con', 'CON'],
  ['int', 'INT'],
  ['wis', 'SAB'],
  ['cha', 'CAR'],
];

interface IProps {
  perk: ILevelPerk;
  path: string;
  onChange: (next: ILevelPerk) => void;
  onRemove: () => void;
}

const PerkFields = ({ perk, path, onChange, onRemove }: IProps) => {
  const handles = useCssHandles(PerkFieldsHandles);
  return (
    <div className={handles.smfPerk}>
      <div className={handles.smfPair}>
        <SelectInput
          label="Tipo de ganho"
          path={`${path}.type`}
          value={perk.type}
          options={TYPES}
          onChange={(type) => onChange({ ...perk, type: type as PerkType })}
        />
        <TextInput
          label="Nome do ganho"
          path={`${path}.name`}
          value={perk.name}
          onChange={(name) => onChange(put(perk, 'name', name))}
        />
        {(perk.type === 'atributo' ||
          perk.attribute ||
          perk.value !== undefined) && (
          <>
            <SelectInput
              label="Atributo"
              path={`${path}.attribute`}
              value={perk.attribute ?? ''}
              options={ATTRIBUTES}
              onChange={(next) => onChange(put(perk, 'attribute', next))}
            />
            <SignedInput
              label="Aumento"
              path={`${path}.value`}
              value={perk.value}
              onChange={(next) => onChange(put(perk, 'value', next))}
            />
          </>
        )}
      </div>
      <AreaInput
        label="Descrição do ganho"
        path={`${path}.description`}
        value={perk.description}
        onChange={(text) => onChange(put(perk, 'description', text))}
      />
      <button
        type="button"
        className={handles.smfFormsRemove}
        onClick={onRemove}
      >
        Remover ganho
      </button>
    </div>
  );
};

export default PerkFields;
