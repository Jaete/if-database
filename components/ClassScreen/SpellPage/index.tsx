'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import type ISpell from '@/db/spells/spell.d';
import type { IRepItem } from '@/lib/classView/screen';
import {
  circleLabel,
  circleTitle,
  spellSchoolKey,
  spellSchools,
} from '@/db/l10n/spells';
import { spellPost } from '@/lib/classPost';
import { classSpellSheet } from '@/lib/spellSheet';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { IScreen } from '../useClassScreen';
import {
  ArrowLeftIcon,
  AstrolabeIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PencilIcon,
  SpellSchoolIcon,
} from '../../Icons';
import GameText from '../../GameText';
import GlossaryText from '../../GlossaryText';
import Folio from '../Folio';
import { useSpell, type ISpellCache } from './useSpell';
import { textDensities, useSpellLayout } from './useSpellLayout';
import ScreenHandles from '../handles';
import SpellPageHandles from './handles';
import '@/styles/components/classSpell.scss';

interface IProps {
  screen: IScreen;
  slug: string;
  cache: ISpellCache;
  /** The spells of the list as it is shown, for "previous" and "next". */
  seq: IRepItem[];
  /** Open the grimoire in a new tab (inside the forum's iframe). */
  embed: boolean;
}

/**
 * A grimoire spell filling the content area of the class screen, with the way
 * back to the list.
 */
const SpellPage = ({ screen, slug, cache, seq, embed }: IProps) => {
  const handles = useCssHandles(SpellPageHandles);
  const shared = useCssHandles(ScreenHandles);
  const at = seq.findIndex((i) => i.power.spell === slug);
  const previous = at < 0 ? undefined : seq[at - 1];
  const next = seq[at + 1] && at >= 0 ? seq[at + 1] : undefined;
  const { spell, classNames, loading, failed } = useSpell(cache, slug, [
    previous?.power.spell,
    next?.power.spell,
  ]);
  const item = screen.items.find((i) => i.power.spell === slug);
  const name = spell?.name ?? item?.power.name ?? 'Magia';
  const { rootRef, heroRef, titleRef, textRef, sheetRef } = useSpellLayout(
    spell ? `${spell.slug}:${classNames ? 1 : 0}` : ''
  );

  const backRef = useRef<HTMLButtonElement>(null);
  // On opening, and when the button walked from is gone (end of the list).
  const opened = useRef(false);
  useEffect(() => {
    if (!opened.current || document.activeElement === document.body) {
      backRef.current?.focus({ preventScroll: true });
    }
    opened.current = true;
  }, [slug]);

  const copy = async (of: ISpell) => {
    try {
      await navigator.clipboard.writeText(spellPost(of));
      screen.notify('Copiado.');
    } catch {
      screen.notify('O navegador bloqueou a cópia.');
    }
  };

  const walk = (to: IRepItem | undefined, back: boolean) =>
    to ? (
      <button
        type="button"
        className={handles.csSpellWalk}
        onClick={() => screen.openItem(to)}
        aria-label={`${back ? 'Magia anterior' : 'Próxima magia'}: ${to.power.name}`}
      >
        {back && <ChevronLeftIcon />}
        <span>{to.power.name}</span>
        {!back && <ChevronRightIcon />}
      </button>
    ) : (
      <span className={handles.csSpellWalk} />
    );

  const walks = at >= 0 && seq.length > 1 && (
    <nav className={handles.csSpellWalks} aria-label="Outras magias da lista">
      {walk(previous, true)}
      <span className={handles.csSpellCount}>
        {at + 1} de {seq.length}
      </span>
      {walk(next, false)}
    </nav>
  );

  const bar = (
    <div className={handles.csSpellBar}>
      <button
        ref={backRef}
        type="button"
        className={handles.csSpellBack}
        onClick={screen.closeSpell}
      >
        <ArrowLeftIcon />
        Voltar para a {screen.chapter === 'busca' ? 'busca' : 'lista'}
      </button>
      {screen.mode !== 'phone' && walks}
      <div className={handles.csSpellTools}>
        {spell && (
          <button
            type="button"
            className={shared.csBtn}
            onClick={() => copy(spell)}
          >
            Copiar para o post
          </button>
        )}
        {spell && screen.view.staff && (
          <Link
            href={`/spells?magia=${encodeURIComponent(slug)}`}
            className={shared.csBtn}
            prefetch={false}
            target={embed ? '_blank' : undefined}
            aria-label={`Editar ${name} no grimório`}
            title="Editar no grimório"
          >
            <PencilIcon />
          </Link>
        )}
      </div>
    </div>
  );

  const schools = spell ? spellSchools(spell) : [];
  const school = spellSchoolKey(schools[0]);
  const root = `${handles.csSpell} ${applyModifiers(handles.csSpell, school)}`;

  if (!spell) {
    return (
      <article
        ref={rootRef}
        className={`${root} ${applyModifiers(handles.csSpell, 'empty')}`}
        aria-label={name}
        data-inner-open
      >
        {bar}
        <div className={handles.csSpellStatus} role="status">
          {loading ? (
            <p>Abrindo a magia…</p>
          ) : (
            <>
              <h2>
                {failed
                  ? 'Não consegui abrir essa magia'
                  : 'Magia não encontrada'}
              </h2>
              <p>
                {failed
                  ? 'Confira a conexão, volte à lista e abra de novo.'
                  : `${item ? `“${name}” está na lista da classe, mas` : 'Essa magia'} não está no grimório.`}
              </p>
            </>
          )}
        </div>
      </article>
    );
  }

  const sheet = classSpellSheet(spell, classNames);
  const classes = [...sheet.linked, ...sheet.loose];
  const text = spell.description?.trim() ?? '';
  const opens = item?.level ?? 0;

  return (
    <article
      ref={rootRef}
      className={root}
      aria-label={spell.name}
      data-inner-open
    >
      {bar}
      <header ref={heroRef} className={handles.csSpellHero}>
        {spell.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className={handles.csSpellArt} src={spell.image} alt="" />
        ) : (
          <div className={handles.csSpellAstro} aria-hidden="true">
            <AstrolabeIcon className={handles.csSpellRing} />
            <SpellSchoolIcon school={school} className={handles.csSpellGlyph} />
          </div>
        )}
        <div ref={titleRef} className={handles.csSpellTitle}>
          <div className={handles.csSpellSeal} aria-hidden="true">
            <b>{circleLabel(spell.circle)}</b>
            <small>{spell.circle === 0 ? 'truque' : 'círculo'}</small>
          </div>
          <div>
            <h2 className={handles.csSpellName}>{spell.name}</h2>
            <p className={handles.csSpellSchool}>
              <SpellSchoolIcon school={school} />
              <span>{schools.join(', ') || 'Escola não informada'}</span>
              <span aria-hidden="true">·</span>
              {circleTitle(spell.circle)}
              {opens > 1 ? ` · abre no nível ${opens}` : ''}
            </p>
            {spell.summary && (
              <p className={handles.csSpellSummary}>
                <GlossaryText text={spell.summary} />
              </p>
            )}
          </div>
        </div>
      </header>

      <div className={handles.csSpellBody} data-cs-frame="">
        <div ref={sheetRef} className={handles.csSpellSheet}>
          <Folio key={slug} max={1} min={200} densities={['m', 'p']}>
            {sheet.quad.length > 0 && (
              <div className={handles.csSpellQuad}>
                {sheet.quad.map((f) => (
                  <div key={f.label}>
                    <span>{f.label}</span>
                    <GlossaryText text={f.value} />
                  </div>
                ))}
              </div>
            )}
            {sheet.fields.length > 0 && (
              <dl className={handles.csSpellFields}>
                {sheet.fields.map((f, i) => (
                  <div key={`${f.label}:${i}`} data-hd={f.label}>
                    <dt>{f.label}</dt>
                    <dd>
                      <GlossaryText text={f.value} />
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            {classes.length > 0 && (
              <div
                className={handles.csSpellKnows}
                data-hd="Classes que conhecem"
              >
                <p>Classes que conhecem</p>
                <ul>
                  {classes.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </div>
            )}
            {sheet.source && (
              <p className={handles.csSpellSource}>
                Fonte:{' '}
                <a
                  className={shared.csLink}
                  href={sheet.source}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  tópico no fórum ↗
                </a>
              </p>
            )}
          </Folio>
        </div>
        <div ref={textRef} className={handles.csSpellText}>
          <Folio
            key={slug}
            max={text.length < 420 ? 1 : 2}
            min={340}
            gap={36}
            densities={textDensities(text.length)}
          >
            {text ? (
              <GameText text={text} staff={!!screen.view.staff} />
            ) : (
              <p className={shared.csEmpty}>Sem descrição.</p>
            )}
          </Folio>
        </div>
      </div>
      {screen.mode === 'phone' && walks}
    </article>
  );
};

export default SpellPage;
