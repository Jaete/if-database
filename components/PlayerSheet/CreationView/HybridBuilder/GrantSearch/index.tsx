'use client';

import { useId, useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import LevelUpButton from '@/components/LevelUpButton';
import Spinner from '@/components/Spinner';
import type { ICitizenRaceTraitRef } from '@/db/citizens/citizen.d';
import { matrixKey } from '@/lib/hybrid/matrix';
import { raceSources, type IHybridResult } from '@/lib/hybrid/rules';
import { classText, sourceText } from '../format';
import { Tag } from '../Note';
import TraitText from '../TraitText';
import HybridBuilderHandles from '../handles';
import type { THybridBuilder } from '../useHybridBuilder';

interface IProps {
  builder: THybridBuilder;
  result: IHybridResult;
  onGrant: (ref: ICitizenRaceTraitRef) => void;
}

/** The list stops here; a narrower search shows the rest. */
const LIMIT = 30;

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const marked = (text: string, query: string) => {
  // Folding keeps the length of precomposed text, so the positions match.
  const at = fold(text).indexOf(query);
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + query.length)}</mark>
      {text.slice(at + query.length)}
    </>
  );
};

/** Any trait of any race, sub-race or evolution in the codex. */
const GrantSearch = ({ builder, result, onGrant }: IProps) => {
  const handles = useCssHandles(HybridBuilderHandles);
  const [query, setQuery] = useState('');
  const id = useId();
  const { book, races, canEdit, allRows, retryAllRows } = builder;
  const wanted = fold(query.trim());

  const rowOf = new Map(
    book!.rows.map((row) => [
      matrixKey({ race: row.race, subrace: row.subrace, name: row.trait }),
      row,
    ])
  );
  const held = new Map(result.traits.map((t) => [matrixKey(t.ref), t]));

  const found = wanted
    ? races.flatMap((race) =>
        raceSources(race).flatMap(({ ref, trait }) => {
          const source = sourceText(race, ref);
          const row = rowOf.get(matrixKey(ref));
          // Limitations are never given away.
          if (row?.strong === 'limitation') return [];
          return fold(`${ref.name} ${source}`).includes(wanted)
            ? [{ ref, trait, source, row }]
            : [];
        })
      )
    : [];

  const action = (ref: ICitizenRaceTraitRef) => {
    const have = held.get(matrixKey(ref));
    const button = (label: string) => (
      <LevelUpButton disabled={!canEdit} onClick={() => onGrant(ref)}>
        {label}
      </LevelUpButton>
    );
    if (!have) return button('Conceder');
    if (have.via === 'staff') return <Tag>Já concedida</Tag>;
    if (have.via === 'strongBlood') {
      return <Tag tone="accent">Já vem do Sangue Forte</Tag>;
    }
    if (have.pendingAnatomy) return button('Liberar');
    if (!have.effective) return button('Conceder para valer');
    return <Tag>Já tem, pela Herança</Tag>;
  };

  const results = () => {
    if (!wanted) {
      return (
        <p className={handles.crMixText}>
          Procura em todas as raças do códice, mesmo nas que não são origem
          deste personagem.
        </p>
      );
    }
    if (allRows === 'loading') {
      return <Spinner>Procurando “{query.trim()}”…</Spinner>;
    }
    if (found.length === 0) {
      return (
        <>
          <p className={handles.crMixText}>Nada com “{query.trim()}”.</p>
          <LevelUpButton onClick={() => setQuery('')}>
            Limpar a busca
          </LevelUpButton>
        </>
      );
    }
    return (
      <>
        <p className={handles.crMixText}>
          {found.length > LIMIT
            ? `${LIMIT} de ${found.length} habilidades. Escreva mais para afinar.`
            : `${found.length} ${found.length === 1 ? 'habilidade' : 'habilidades'}`}
        </p>
        {found.slice(0, LIMIT).map(({ ref, trait, source, row }) => (
          <div key={matrixKey(ref)} className={handles.crMixGrant}>
            <div className={handles.crMixGrantName}>
              <h5>{marked(ref.name, wanted)}</h5>
              <small>{marked(source, wanted)}</small>
            </div>
            <div className={handles.crMixGrantActs}>
              {allRows === 'ready' && (
                <span className={handles.crMixCost}>{classText(row?.cls)}</span>
              )}
              {action(ref)}
            </div>
            <TraitText text={trait.description ?? ''} />
          </div>
        ))}
      </>
    );
  };

  return (
    <section className={handles.crMixGroup}>
      <h4 className={handles.crMixGroupHead}>
        <label htmlFor={id}>Conceder habilidade</label>
      </h4>
      <input
        id={id}
        type="search"
        autoComplete="off"
        className={handles.crMixFind}
        placeholder="Nome, raça, sub-raça ou evolução"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {allRows === 'failed' && (
        <div role="alert">
          <p className={handles.crMixText}>A classificação não carregou.</p>
          <LevelUpButton onClick={retryAllRows}>Tentar de novo</LevelUpButton>
        </div>
      )}
      <div className={handles.crMixFound} aria-live="polite">
        {results()}
      </div>
    </section>
  );
};

export default GrantSearch;
