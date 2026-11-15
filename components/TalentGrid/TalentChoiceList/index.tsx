'use client';

import { useMemo, useState } from 'react';
import type { ITalentChoice } from '@/lib/catalogChoice';
import { classSlug } from '@/db/l10n/classes';
import {
  buildKnownTalentNames,
  ownedTalentNames,
  talentLockReasons,
} from '@/lib/talentLock';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import ChoiceTag from '../../ChoiceTag';
import TalentChoiceListHandles from './handles';
import '@/styles/components/talentChoiceList.scss';

interface IProps {
  choice: ITalentChoice;
}

const CLASS_FILTER = '__classe';

/**
 * A lista de talentos do catálogo quando a ficha está escolhendo um.
 *
 * Mostra os gerais e os da classe juntos (é o que a regra do jogo soma numa
 * vaga). Um talento que pede nível acima do personagem, ou outro talento que a
 * ficha não tem, aparece TRAVADO, com o motivo (o jogador se planeja por ele) e
 * depois dos livres. Pré-requisito em texto livre (atributo, perícia…) só
 * informa.
 */
const TalentChoiceList = ({ choice }: IProps) => {
  const handles = useCssHandles(TalentChoiceListHandles);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [openKey, setOpenKey] = useState<string | null>(null);

  // Cada opção com o que a trava ("Atirador 4", "talento Saque Rápido").
  const eligible = useMemo(() => {
    const known = buildKnownTalentNames(choice.options.map((o) => o.name));
    const nameOf = new Map(choice.options.map((o) => [o.key, o.name]));
    // Possuído é um só: os escolhidos (rascunho incluído) e os concedidos.
    const owned = ownedTalentNames(
      Object.entries(choice.taken).flatMap(([key, n]) =>
        n > 0 && nameOf.has(key) ? [{ name: nameOf.get(key) as string }] : []
      ),
      choice.granted
    );
    return choice.options.map((option) => ({
      ...option,
      locks: talentLockReasons(option, {
        level: choice.level,
        className: choice.className,
        known,
        owned,
      }),
    }));
  }, [
    choice.options,
    choice.className,
    choice.level,
    choice.taken,
    choice.granted,
  ]);

  const categories = useMemo(
    () =>
      [
        ...new Set(
          eligible
            .filter((o) => o.scope === 'general')
            .map((o) => o.category)
            .filter(Boolean)
        ),
      ].sort((a, b) => String(a).localeCompare(String(b), 'pt-BR')) as string[],
    [eligible]
  );

  const visible = useMemo(() => {
    const needle = classSlug(query);
    return eligible
      .filter((o) => !needle || classSlug(o.name).includes(needle))
      .filter((o) =>
        category === CLASS_FILTER
          ? o.scope === 'class'
          : !category || o.category === category
      )
      .sort(
        (a, b) =>
          Number(a.locks.length > 0) - Number(b.locks.length > 0) ||
          Number(b.scope === 'class') - Number(a.scope === 'class') ||
          a.name.localeCompare(b.name, 'pt-BR')
      );
  }, [eligible, query, category]);

  const { open } = choice;
  // As vagas são as do nível `at`: o talento geral pede vaga geral; o da
  // classe serve nas duas.
  const noSlot = open.general + open.class === 0;
  const fits = (scope: 'general' | 'class') =>
    scope === 'general' ? open.general > 0 : open.general + open.class > 0;

  return (
    <div className={handles.talentPick}>
      <header className={handles.talentPickHead}>
        <h2 className={handles.talentPickTitle}>Talentos</h2>
        <p className={handles.talentPickLead}>
          {noSlot
            ? `Não há vaga livre no nível ${choice.at}: remova um talento na ficha para trocar.`
            : `Vaga do nível ${choice.at}: ${open.general} geral, ${open.class} só da classe. Um talento de ${choice.className || 'classe'} serve nas duas.`}
        </p>
      </header>

      <div className={handles.talentPickTools}>
        <input
          className={handles.talentPickSearch}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar talento pelo nome..."
          aria-label="Buscar talento pelo nome"
        />
        <select
          className={handles.talentPickSelect}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Filtrar por categoria"
        >
          <option value="">Todas as categorias</option>
          <option value={CLASS_FILTER}>Da classe</option>
          {categories.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </div>

      <p className={handles.talentPickCount}>
        {`${visible.filter((o) => o.locks.length === 0).length} livres e ${visible.filter((o) => o.locks.length > 0).length} travados (de ${eligible.length}) no nível ${choice.level}`}
      </p>

      <ul className={handles.talentPickList}>
        {visible.length === 0 && (
          <li className={handles.talentPickEmpty}>
            Nenhum talento encontrado.
          </li>
        )}
        {visible.map((option) => {
          const times = choice.taken[option.key] ?? 0;
          const repeated = times > 0 && !option.stackable;
          const locked = option.locks.length > 0;
          const blocked = locked || repeated || !fits(option.scope);
          const isOpen = openKey === option.key;
          return (
            <li
              key={option.key}
              className={`${handles.talentPickItem}${
                isOpen
                  ? ` ${applyModifiers(handles.talentPickItem, 'open')}`
                  : ''
              }${
                locked
                  ? ` ${applyModifiers(handles.talentPickItem, 'locked')}`
                  : ''
              }`}
            >
              <button
                type="button"
                className={handles.talentPickRow}
                aria-expanded={isOpen}
                onClick={() => setOpenKey(isOpen ? null : option.key)}
              >
                <span
                  className={`${handles.talentPickScope}${
                    option.scope === 'class'
                      ? ` ${applyModifiers(handles.talentPickScope, 'class')}`
                      : ''
                  }`}
                >
                  {option.scope === 'class' ? 'classe' : 'geral'}
                </span>
                <span className={handles.talentPickName}>{option.name}</span>
                <span className={handles.talentPickMeta}>
                  {option.scope === 'class'
                    ? (option.group ?? choice.className)
                    : option.category}
                </span>
                {locked && (
                  <ChoiceTag kind="blocked">
                    {`Requer ${option.locks.join(', ')}`}
                  </ChoiceTag>
                )}
                {times > 0 && (
                  <ChoiceTag kind="chosen">
                    {times > 1 ? `Escolhido ×${times}` : 'Escolhido'}
                  </ChoiceTag>
                )}
              </button>
              {isOpen && (
                <div className={handles.talentPickBody}>
                  {option.prerequisites && (
                    <p className={handles.talentPickPrereq}>
                      <b>Pré-requisito:</b> {option.prerequisites}
                    </p>
                  )}
                  <p className={handles.talentPickText}>
                    {option.description || 'Sem descrição.'}
                  </p>
                  <div className={handles.talentPickAct}>
                    <button
                      type="button"
                      disabled={blocked}
                      onClick={() => choice.onPick(option)}
                    >
                      {locked
                        ? `Requer ${option.locks.join(', ')}`
                        : repeated
                          ? option.repeatForbiddenByClass
                            ? 'A classe não deixa repetir este talento'
                            : 'Este talento não se repete'
                          : !fits(option.scope)
                            ? `Sem vaga geral livre no nível ${choice.at}`
                            : `Escolher para o nível ${choice.at}`}
                    </button>
                    {option.stackable && times > 0 && (
                      <ChoiceTag kind="warn">pode se repetir</ChoiceTag>
                    )}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export default TalentChoiceList;
