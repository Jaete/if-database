'use client';

import { useState } from 'react';
import type { IFormMonster } from '@/db/summons/summon';
import { useCssHandles } from '@/hooks/useCssHandles';
import { fold } from '@/lib/raceDoc/text';
import InlineNotice from '../../InlineNotice';
import CheckboxInput from '../CheckboxInput';
import TextInput from '../TextInput';
import type { IBestiary, IMonsterRow } from '../useBestiary';
import MonsterRefHandles from './handles';

interface IProps {
  path: string;
  value: IFormMonster | undefined;
  bestiary: IBestiary;
  onChange: (next: IFormMonster | undefined) => void;
}

const HITS = 8;

/** The Bestiary creature a form points to, and whether its sheet is followed. */
const MonsterRef = ({ path, value, bestiary, onChange }: IProps) => {
  const handles = useCssHandles(MonsterRefHandles);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const { index, failed } = bestiary;
  const monster = index?.find((m) => String(m._id) === value?.id);
  const lost = !!value && !!index && !monster;
  const hits =
    query.trim() && index
      ? index.filter((m) => fold(m.name).includes(fold(query))).slice(0, HITS)
      : [];

  const pick = (row: IMonsterRow) => {
    onChange({ id: String(row._id), useSheet: value?.useSheet ?? true });
    setQuery('');
    setSearching(false);
  };

  const thumb = (row: IMonsterRow) => (
    <span
      className={handles.smfRefThumb}
      style={
        row.image
          ? { backgroundImage: `url(${JSON.stringify(row.image)})` }
          : undefined
      }
      aria-hidden="true"
    />
  );

  return (
    <div className={handles.smfRef} data-path={path}>
      <h4 className={handles.smfRefTitle}>Referência ao Bestiário</h4>
      {failed && (
        <InlineNotice tone="error">
          Não consegui ler o Bestiário. Os valores próprios continuam aqui.
        </InlineNotice>
      )}
      {lost && (
        <InlineNotice tone="error">
          Referência não encontrada: a criatura foi excluída do Bestiário. Os
          valores próprios desta forma continuam aqui. Escolha outra ou tire a
          referência.
        </InlineNotice>
      )}
      {monster && !searching && (
        <>
          <div className={handles.smfRefRow}>
            {thumb(monster)}
            <span className={handles.smfRefName}>
              <b>{monster.name}</b>
              <small>Criatura do Bestiário</small>
            </span>
            <span className={handles.smfRefActions}>
              <button
                type="button"
                className={handles.smfRefButton}
                onClick={() => setSearching(true)}
              >
                Trocar
              </button>
              <button
                type="button"
                className={handles.smfRefButton}
                onClick={() => onChange(undefined)}
              >
                Tirar
              </button>
            </span>
          </div>
          <CheckboxInput
            label="Acompanhar a ficha dela"
            checked={!!value?.useSheet}
            onChange={(useSheet) => onChange({ id: value!.id, useSheet })}
          />
          <p className={handles.smfRefHint}>
            {value?.useSheet
              ? 'Quando ela mudar no Bestiário, os campos marcados “Bestiário” mudam junto. Os que você escrever ficam como estão.'
              : 'Só o link aparece para o jogador. Nenhum número vem do Bestiário.'}
          </p>
        </>
      )}
      {(!monster || searching) && (
        <>
          <TextInput
            label="Buscar no Bestiário"
            path={`${path}.id`}
            placeholder={index ? 'Nome da criatura' : 'Carregando…'}
            value={query}
            onChange={setQuery}
          />
          {query.trim() && index && (
            <ul className={handles.smfRefHits} aria-label="Resultados">
              {hits.length ? (
                hits.map((row) => (
                  <li key={String(row._id)}>
                    <button type="button" onClick={() => pick(row)}>
                      {thumb(row)}
                      <span>{row.name}</span>
                    </button>
                  </li>
                ))
              ) : (
                <li className={handles.smfRefNone}>
                  Nenhuma criatura com esse nome.
                </li>
              )}
            </ul>
          )}
          {searching && monster && (
            <button
              type="button"
              className={handles.smfRefLink}
              onClick={() => {
                setSearching(false);
                setQuery('');
              }}
            >
              Manter {monster.name}
            </button>
          )}
          {lost && (
            <button
              type="button"
              className={handles.smfRefLink}
              onClick={() => onChange(undefined)}
            >
              Tirar a referência
            </button>
          )}
          {!value && (
            <p className={handles.smfRefHint}>
              Opcional. Com a referência, a forma lê os números da criatura e
              você muda só o que for diferente.
            </p>
          )}
        </>
      )}
    </div>
  );
};

export default MonsterRef;
