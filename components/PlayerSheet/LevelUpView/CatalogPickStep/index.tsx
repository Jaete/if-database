'use client';

import { useRef, useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { sheetSounds } from '@/lib/sheetSounds';
import { FREE_TEXT_MAX, catalogItemNoun } from '@/lib/catalogPicks';
import type { IStepProps, ToggleCatalogTalent } from '../types';
import { catalogPickedCount, catalogTalentPool } from '../useLevelDraft';
import ConfirmModal from '../../../ConfirmModal';
import LevelUpChoice from '../../LevelUpChoice';
import LevelUpDetail from '../../LevelUpDetail';
import LevelUpPill from '../../LevelUpPill';
import LevelUpViewHandles from '../handles';

interface IProps extends IStepProps {
  /** Slug da lista de escolha da classe deste passo. */
  slug: string;
  toggleCatalogTalent: ToggleCatalogTalent;
}

const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Uma lista de escolha da classe ("Técnicas de Investida", "Formas de
 * Fúria"): escolhe-se o número que o nível dá, sem repetir o que já foi
 * escolhido antes. O requisito de cada item é conferido contra a ficha: o que
 * não se cumpre aparece travado, com o motivo, depois dos livres. Um item
 * travado que já está escolhido (rascunho restaurado de um selo da staff)
 * continua desmarcável. Quando a lista aceita talento no lugar do item
 * (`orTalent`), um seletor alterna só a lista à vista; as escolhas somam na
 * mesma vaga, e com uma vaga só escolher outro troca (depois de confirmar).
 */
const CatalogPickStep = ({
  plan,
  draft,
  patch,
  slug,
  toggleCatalogTalent,
}: IProps) => {
  const handles = useCssHandles(LevelUpViewHandles);
  const cat = plan.catalogPicks.find((c) => c.slug === slug);
  const [hover, setHover] = useState<string | null>(null);
  const [free, setFree] = useState('');
  const [view, setView] = useState<'item' | 'talent' | null>(null);
  const [swap, setSwap] = useState<{
    kind: 'item' | 'talent';
    key: string;
  } | null>(null);
  const chipsRef = useRef<HTMLSpanElement>(null);
  if (!cat) return null;

  const picks = draft.catalogPicks[slug] ?? [];
  const talentPicks = draft.catalogTalents[slug] ?? [];
  const taken = catalogPickedCount(draft, slug);
  const full = taken >= cat.need;
  // Com uma vaga só, uma carta livre sempre se escolhe (troca a atual).
  const swaps = !!cat.orTalent && cat.need === 1;
  const lockFull = full && !swaps;
  const set = (next: string[]) =>
    patch({ catalogPicks: { ...draft.catalogPicks, [slug]: next } });
  const label = cat.freeTextLabel;
  const freePicks = label
    ? picks.filter((p) => p.startsWith(`${label}: `))
    : [];
  // Enter ou "Usar este": acrescenta. Com a lista cheia o campo desliga, então
  // o foco vai para o chip recém-criado (onde dá para desfazer).
  const add = () => {
    const text = free.trim();
    if (!label || !text || full) return;
    set([...picks, `${label}: ${text}`]);
    setFree('');
    sheetSounds.play('pick');
    if (picks.length + 1 >= cat.need) {
      window.setTimeout(() => {
        const chips =
          chipsRef.current?.querySelectorAll<HTMLElement>('[data-chip]');
        chips?.[chips.length - 1]?.focus();
      }, 0);
    }
  };
  const options = [...cat.options].sort((a, b) => Number(b.ok) - Number(a.ok));
  const pool = catalogTalentPool(plan, draft, cat);
  const itemOff = options.length === 0;
  const talentOff = !cat.orTalent || pool.length === 0;
  let mode =
    view ?? (talentPicks.length > 0 && picks.length === 0 ? 'talent' : 'item');
  if (mode === 'talent' && talentOff) mode = 'item';
  if (mode === 'item' && itemOff && !talentOff) mode = 'talent';

  const classLower = plan.className.toLowerCase();
  const itemNoun = capitalize(catalogItemNoun(cat.name).split(' ')[0]);
  const talentNoun =
    cat.orTalent === 'class' ? `talento de ${classLower}` : 'talento';
  const talentLabel =
    cat.orTalent === 'class' ? `Talento de ${classLower}` : 'Talento';
  const talentKind = (scope: 'general' | 'class') =>
    scope === 'general' ? 'Talento geral' : `Talento de ${plan.className}`;

  const place = (kind: 'item' | 'talent', key: string) => {
    if (kind === 'item') {
      patch({
        catalogPicks: { ...draft.catalogPicks, [slug]: [key] },
        catalogTalents: { ...draft.catalogTalents, [slug]: [] },
      });
    } else {
      toggleCatalogTalent(slug, key);
    }
    setHover(key);
    sheetSounds.play('pick');
  };
  const selectItem = (name: string) => {
    if (picks.includes(name)) {
      set(picks.filter((p) => p !== name));
      sheetSounds.play('unpick');
    } else if (swaps && taken >= 1) {
      setSwap({ kind: 'item', key: name });
    } else {
      set([...picks, name]);
      sheetSounds.play('pick');
    }
    setHover(name);
  };
  const selectTalent = (key: string) => {
    if (talentPicks.includes(key)) {
      toggleCatalogTalent(slug, key);
      sheetSounds.play('unpick');
    } else if (swaps && taken >= 1) {
      setSwap({ kind: 'talent', key });
    } else {
      toggleCatalogTalent(slug, key);
      sheetSounds.play('pick');
    }
    setHover(key);
  };

  const list = mode === 'item' ? options : pool;
  const freeCount = list.filter((o) => o.ok).length;
  const lockCount = list.length - freeCount;
  const segSub = (l: { ok: boolean }[]) =>
    `${l.filter((o) => o.ok).length} livres · ${l.filter((o) => !o.ok).length} com requisito`;
  const count = (n: number) => `${n} ${n === 1 ? 'escolha' : 'escolhas'}`;

  const focusItem =
    mode === 'item'
      ? (options.find((o) => o.name === hover) ??
        options.find((o) => o.name === picks[picks.length - 1]) ??
        options[0])
      : undefined;
  const focusTalent =
    mode === 'talent'
      ? (pool.find((t) => t.key === hover) ??
        pool.find((t) => t.key === talentPicks[talentPicks.length - 1]) ??
        pool[0])
      : undefined;
  const situation = (
    ok: boolean,
    on: boolean,
    missing: string[],
    prefix: string
  ) => {
    if (on) return 'Já escolhido';
    if (!ok) return `${prefix}: ${missing.join(', ')}`;
    if (full && cat.need > 1)
      return 'Vagas cheias: tire uma escolha para trocar';
    if (full) return 'Disponível (troca a escolha atual)';
    return 'Disponível';
  };
  const slots = cat.need > 1 && (
    <>
      <dt>Vagas</dt>
      <dd>
        {taken} de {cat.need} ocupadas
      </dd>
    </>
  );
  const chips = cat.orTalent
    ? [
        ...picks
          .filter((p) => !label || !p.startsWith(`${label}: `))
          .map((name) => ({ name, kind: itemNoun, talent: false, key: '' })),
        ...talentPicks.map((key) => ({
          name: pool.find((t) => t.key === key)?.name ?? key,
          key,
          kind: 'Talento',
          talent: true,
        })),
      ]
    : [];

  return (
    <div className={handles.luContent}>
      <div className={handles.luPane}>
        <div className={handles.luPaneHead}>
          <h3>{cat.name}</h3>
          {cat.orTalent ? (
            <p>
              {cat.need === 1 ? (
                <>
                  Escolha{' '}
                  <b>
                    1 {itemNoun.toLowerCase()} ou 1 {talentNoun}
                  </b>
                  . Trocar de lista não apaga o que já foi escolhido. O que já
                  está na ficha não aparece.
                </>
              ) : (
                <>
                  Escolha <b>{cat.need}</b>, entre {cat.name.toLowerCase()} e{' '}
                  {talentNoun.replace(/^talento/, 'talentos')}, em qualquer
                  combinação. Trocar de lista não apaga o que já foi escolhido.
                </>
              )}
            </p>
          ) : (
            <p>
              Escolha{' '}
              <b>
                {cat.need} {cat.need === 1 ? 'item' : 'itens'}
              </b>{' '}
              desta lista. O que já foi escolhido antes não aparece.
            </p>
          )}
        </div>
        {cat.orTalent && (
          <div
            className={handles.luModeSeg}
            role="radiogroup"
            aria-label="Mostrar lista"
          >
            {(
              [
                [
                  'item',
                  itemNoun,
                  itemOff ? 'Nenhum sobrando nesta lista' : segSub(options),
                  itemOff,
                  picks.length,
                ],
                [
                  'talent',
                  talentLabel,
                  talentOff
                    ? `Nenhum sobrando: todos os talentos ${
                        cat.orTalent === 'class' ? `de ${classLower} ` : ''
                      }já estão na ficha`
                    : segSub(pool),
                  talentOff,
                  talentPicks.length,
                ],
              ] as const
            ).map(([key, title, sub, off, n]) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={mode === key}
                disabled={off}
                onClick={() => {
                  if (mode === key) return;
                  setView(key);
                  setHover(null);
                  sheetSounds.play('pick');
                }}
              >
                <b>
                  {title}
                  {n > 0 && (
                    <>
                      {' '}
                      <LevelUpPill tone="novo">{count(n)}</LevelUpPill>
                    </>
                  )}
                </b>
                <small>{sub}</small>
              </button>
            ))}
          </div>
        )}
        <div className={handles.luFilterRow}>
          <span className={handles.luCounter}>
            <b>{freeCount}</b> disponíveis · {lockCount} com requisito pendente
          </span>
          <span className={handles.luCounter}>
            Escolhidos{' '}
            <b>
              {taken}/{cat.need}
            </b>
          </span>
        </div>
        {chips.length > 0 && (
          <span className={handles.luFreeChips}>
            {chips.map((c) => (
              <button
                key={`${c.talent ? 't' : 'i'}-${c.name}`}
                type="button"
                className={handles.luFreeChip}
                onClick={() =>
                  c.talent && c.key
                    ? toggleCatalogTalent(slug, c.key)
                    : set(picks.filter((x) => x !== c.name))
                }
                aria-label={`Remover ${c.name}`}
              >
                {c.name} · {c.kind} ×
              </button>
            ))}
          </span>
        )}
        <div
          className={handles.luChoices}
          role="group"
          aria-label={mode === 'item' ? cat.name : talentLabel}
        >
          {mode === 'item' &&
            options.map((o) => {
              const on = picks.includes(o.name);
              return (
                <LevelUpChoice
                  key={o.name}
                  name={o.name}
                  description={o.description}
                  selected={on}
                  locked={(!o.ok && !on) || (!on && lockFull)}
                  requirement={o.ok ? undefined : o.missing.join(', ')}
                  onHover={() => setHover(o.name)}
                  onSelect={() => selectItem(o.name)}
                />
              );
            })}
          {mode === 'talent' &&
            pool.map((t) => {
              const on = talentPicks.includes(t.key);
              return (
                <LevelUpChoice
                  key={t.key}
                  name={t.name}
                  description={t.description}
                  selected={on}
                  locked={(!t.ok && !on) || (!on && lockFull)}
                  tags={
                    <>
                      <LevelUpPill
                        tone={t.scope === 'general' ? 'muted' : 'gold'}
                      >
                        {t.scope === 'general' ? 'geral' : classLower}
                      </LevelUpPill>
                      {t.stackable && (
                        <LevelUpPill tone="muted">acumulável</LevelUpPill>
                      )}
                    </>
                  }
                  requirement={t.ok ? undefined : t.missing.join(', ')}
                  onHover={() => setHover(t.key)}
                  onSelect={() => selectTalent(t.key)}
                />
              );
            })}
        </div>
        {label && (
          <div className={handles.luFreeRow}>
            <label className={handles.luFreeLabel}>
              <span>{label}</span>
              <input
                className={handles.luFreeInput}
                value={free}
                maxLength={FREE_TEXT_MAX}
                disabled={full}
                placeholder={full ? 'Tudo escolhido' : 'Escreva e tecle Enter'}
                onChange={(e) => setFree(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    add();
                  }
                }}
              />
            </label>
            <button
              type="button"
              className={handles.luFreeAdd}
              disabled={!free.trim() || full}
              onClick={add}
            >
              Usar este
            </button>
            {freePicks.length > 0 && (
              <span ref={chipsRef} className={handles.luFreeChips}>
                {freePicks.map((p) => (
                  <button
                    key={p}
                    type="button"
                    data-chip
                    className={handles.luFreeChip}
                    onClick={() => set(picks.filter((x) => x !== p))}
                    aria-label={`Remover ${p}`}
                  >
                    {p.slice(label.length + 2)} ×
                  </button>
                ))}
              </span>
            )}
          </div>
        )}
      </div>
      {focusItem && (
        <LevelUpDetail
          kind={cat.name}
          title={focusItem.name}
          body={focusItem.description}
          meta={
            <dl>
              <dt>Requisito</dt>
              <dd>{focusItem.requirement || 'Nenhum'}</dd>
              <dt>Situação</dt>
              <dd>
                {cat.orTalent
                  ? situation(
                      focusItem.ok,
                      picks.includes(focusItem.name),
                      focusItem.missing,
                      'Travado'
                    )
                  : picks.includes(focusItem.name)
                    ? 'Já escolhido'
                    : focusItem.ok
                      ? 'Disponível'
                      : `Travado: ${focusItem.missing.join(', ')}`}
              </dd>
              {slots}
            </dl>
          }
        />
      )}
      {focusTalent && (
        <LevelUpDetail
          kind={talentKind(focusTalent.scope)}
          title={focusTalent.name}
          body={focusTalent.description}
          meta={
            <dl>
              <dt>Requisito</dt>
              <dd>{focusTalent.prerequisites || 'Nenhum'}</dd>
              <dt>Situação</dt>
              <dd>
                {situation(
                  focusTalent.ok,
                  talentPicks.includes(focusTalent.key),
                  focusTalent.missing,
                  'Falta'
                )}
              </dd>
              {slots}
            </dl>
          }
        />
      )}
      <ConfirmModal
        isOpen={swap !== null}
        onClose={() => setSwap(null)}
        onConfirm={() => swap && place(swap.kind, swap.key)}
        title="Trocar escolha"
        message="Selecionar este vai trocar o que você já escolheu. Confirma?"
        confirmLabel="Trocar"
        cancelLabel="Cancelar"
      />
    </div>
  );
};

export default CatalogPickStep;
