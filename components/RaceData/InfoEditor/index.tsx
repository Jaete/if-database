'use client';

import { useState } from 'react';
import type { IRaceProfile } from '@/db/races/race.d';
import { useCssHandles } from '@/hooks/useCssHandles';
import { exclusiveOf } from '@/lib/raceView';
import RaceField from '../../RaceField';
import RaceFieldHandles from '../../RaceField/handles';
import RaceModal from '../../RaceModal';
import PairListEditor from '../PairListEditor';
import TextEditorHandles from '../TextEditor/handles';
import {
  INFO_SHEET_FIELDS,
  INFO_TEXT_FIELDS,
  type IInfoForm,
  type InfoTextName,
} from '../fields';

interface IProps {
  title: string;
  profile: IRaceProfile;
  /** O perfil da raça, quando o editor é de uma sub-raça ou evolução. */
  inheritFrom?: IRaceProfile;
  error: string | null;
  onSave: (form: IInfoForm) => Promise<boolean>;
  onClose: () => void;
}

const RARITIES = [
  'Comum',
  'Presença regional',
  'Rara',
  'Extraordinária',
  'Única',
  'Variável conforme a sub-raça',
];

const LABELS: Record<(typeof INFO_TEXT_FIELDS)[number], string> = {
  rarity: 'Raridade',
  exclusiveOf: 'Exclusivo de',
  epithet: 'Subtítulo',
  aka: 'Nome histórico',
  size: 'Tamanho',
  height: 'Altura',
  maturity: 'Maturidade',
  longevity: 'Longevidade',
  speed: 'Deslocamento',
};

const PLACEHOLDERS: Partial<Record<InfoTextName, string>> = {
  epithet: 'ex.: Os Escudos de Sangue Dracônico',
  aka: 'ex.: Infantaria',
  speed: 'ex.: 9 m (terra), 9 m (voo)',
  exclusiveOf: 'Só com Acesso exclusivo: nome do personagem',
};

/**
 * "Informações gerais" da raça 2.0, da sub-raça ou da evolução: acesso,
 * raridade, campos tipados, fatos livres e disponibilidade por sexo, mais os
 * traços de ficha e as correções da criação (o que o lápis de traços editava).
 */
const InfoEditor = ({
  title,
  profile,
  inheritFrom,
  error,
  onSave,
  onClose,
}: IProps) => {
  const fld = useCssHandles(RaceFieldHandles);
  const grid = useCssHandles(TextEditorHandles);
  const [form, setForm] = useState<IInfoForm>(() => {
    const text = {} as Record<InfoTextName, string>;
    for (const name of INFO_TEXT_FIELDS) text[name] = profile[name] ?? '';
    for (const { name } of INFO_SHEET_FIELDS) text[name] = profile[name] ?? '';
    // Raças antigas só têm o dono do acesso exclusivo no fato "Acesso".
    text.exclusiveOf = exclusiveOf(profile) ?? '';
    return {
      access: profile.access ?? '',
      text,
      facts: (profile.facts ?? []).map((f) => ({ ...f })),
      sex: profile.availability?.sex ?? '',
      sexNote: profile.availability?.note ?? '',
    };
  });

  const setText = (name: InfoTextName, value: string) =>
    setForm((prev) => ({ ...prev, text: { ...prev.text, [name]: value } }));

  const textField = (name: InfoTextName, label: string, extra = {}) => (
    <RaceField
      key={name}
      label={label}
      value={form.text[name]}
      onChange={(next) => setText(name, next)}
      placeholder={
        PLACEHOLDERS[name] ??
        (inheritFrom?.[name as keyof IRaceProfile]
          ? `Vazio herda: ${String(inheritFrom[name as keyof IRaceProfile])}`
          : undefined)
      }
      {...extra}
    />
  );

  return (
    <RaceModal
      title={title}
      wide
      onClose={onClose}
      error={error}
      onSave={() => onSave(form)}
    >
      <div className={grid.raceTextGrid}>
        <label className={fld.raceFld}>
          <span className={fld.raceFldLabel}>Acesso</span>
          <select
            className={fld.raceInp}
            value={form.access}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                access: e.target.value as IInfoForm['access'],
              }))
            }
          >
            <option value="">Sem definição</option>
            <option value="convencional">Convencional</option>
            <option value="restrito">Restrito</option>
            <option value="exclusivo">Exclusivo</option>
          </select>
        </label>
        <RaceField
          label="Raridade"
          value={form.text.rarity}
          onChange={(next) => setText('rarity', next)}
          list="race-rarity-list"
          placeholder={
            inheritFrom?.rarity
              ? `Vazio herda: ${inheritFrom.rarity}`
              : 'Sem definição'
          }
        />
        <datalist id="race-rarity-list">
          {RARITIES.map((r) => (
            <option key={r} value={r} />
          ))}
        </datalist>
        {form.access === 'exclusivo' &&
          textField('exclusiveOf', LABELS.exclusiveOf, {
            hint: 'Aparece na etiqueta: “Exclusivo de …”.',
          })}
      </div>
      <div className={grid.raceTextGrid}>
        {textField('epithet', LABELS.epithet)}
        {textField('aka', LABELS.aka)}
        {textField('size', LABELS.size, { list: 'race-size-list' })}
        <datalist id="race-size-list">
          {['Miúdo', 'Pequeno', 'Médio', 'Grande', 'Enorme'].map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        {textField('height', LABELS.height)}
        {textField('maturity', LABELS.maturity)}
        {textField('longevity', LABELS.longevity)}
        {textField('speed', LABELS.speed, {
          hint: 'Texto livre; a ficha lê os metros de terra, ar e água dele.',
        })}
      </div>

      <fieldset className={fld.raceFieldset}>
        <legend>Fatos livres · aparecem na ficha, na ordem</legend>
        <PairListEditor
          noun="fato"
          addLabel="Fato"
          labelPlaceholder="Rótulo, ex.: Pigmentação"
          items={form.facts}
          onChange={(facts) => setForm((prev) => ({ ...prev, facts }))}
          sortable
        />
      </fieldset>

      <fieldset className={fld.raceFieldset}>
        <legend>Disponibilidade por sexo</legend>
        <div className={grid.raceTextGrid}>
          <label className={fld.raceFld}>
            <span className={fld.raceFldLabel}>Quem pode escolher</span>
            <select
              className={fld.raceInp}
              value={form.sex}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  sex: e.target.value as IInfoForm['sex'],
                }))
              }
            >
              <option value="">Sem restrição</option>
              <option value="M">Só personagens masculinos</option>
              <option value="F">Só personagens femininas</option>
            </select>
            <small className={fld.raceFldHint}>
              Só dado: nenhuma validação da ficha lê isto.
            </small>
          </label>
          <RaceField
            label="Nota"
            value={form.sexNote}
            onChange={(next) => setForm((prev) => ({ ...prev, sexNote: next }))}
          />
        </div>
      </fieldset>

      <fieldset className={fld.raceFieldset}>
        <legend>Traços de ficha e correções da criação</legend>
        <div className={grid.raceTextGrid}>
          {INFO_SHEET_FIELDS.map((f) => (
            <RaceField
              key={f.name}
              label={f.label}
              multiline
              rows={2}
              value={form.text[f.name]}
              onChange={(next) => setText(f.name, next)}
              placeholder={
                'placeholder' in f
                  ? f.placeholder
                  : inheritFrom?.[f.name]
                    ? 'Vazio = herda da raça'
                    : undefined
              }
            />
          ))}
        </div>
      </fieldset>
    </RaceModal>
  );
};

export default InfoEditor;
