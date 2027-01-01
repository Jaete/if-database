'use client';

import type IDeity from '@/db/deities/deity';
import { resolveDomain } from '@/db/l10n/domains';
import { useCssHandles } from '@/hooks/useCssHandles';
import GameText from '../../GameText';
import DevotionHandles from './handles';

// "Trevas" is a Cleric-catalog equivalence only; the Pantheon keeps the word.
const domainName = (label: string) =>
  label === 'Trevas' ? label : (resolveDomain(label)?.name ?? label);

interface IProps {
  deity: IDeity;
}

/** "A, B ou C", as the forum writes it. */
const joinOr = (items: string[]): string =>
  items.length < 2
    ? items.join('')
    : `${items.slice(0, -1).join(', ')} ou ${items[items.length - 1]}`;

/** What belongs to the deity, whatever the class of the devotee. */
const Devotion = ({ deity }: IProps) => {
  const handles = useCssHandles(DevotionHandles);
  const { divineTrait: trait } = deity;

  return (
    <article className={handles.deityPage}>
      <h1 className={handles.deityPageTitle}>Devoção a {deity.name}</h1>
      <p className={handles.deityLead}>
        O que pertence à divindade, sem depender da classe de quem a segue.
      </p>
      <div className={handles.deityDevotion}>
        <section>
          <h2>Domínios</h2>
          <ul className={handles.deityDomains}>
            {deity.domains.map((domain) => (
              <li key={domain.label}>{domainName(domain.label)}</li>
            ))}
          </ul>
          {deity.subdomains.length > 0 && (
            <>
              <h3>Subdomínios</h3>
              <ul className={handles.deityDomains}>
                {deity.subdomains.map((name) => (
                  <li key={name}>{name}</li>
                ))}
              </ul>
            </>
          )}
          <p className={handles.deityDomainsHint}>
            Os poderes dos Domínios ainda não foram escritos.
          </p>
        </section>
        {deity.favoriteWeapons.length > 0 && (
          <section>
            <h2>Arma Predileta</h2>
            <p className={handles.deityWeapon}>
              {joinOr(deity.favoriteWeapons)}
            </p>
          </section>
        )}
        {trait && (
          <section className={handles.deityTrait}>
            <div className={handles.deityTraitHead}>
              <h2>Traço Divino</h2>
              {trait.needsReview && (
                <span className={handles.deityTraitTag}>A revisar no 2.0</span>
              )}
            </div>
            <p className={handles.deityDomainsHint}>
              Para devotos de qualquer classe. O efeito é do sistema antigo e
              não altera a ficha.
            </p>
            <p className={handles.deityTraitName}>{trait.name}</p>
            <div className={handles.deityTraitBody}>
              <GameText text={trait.text} />
              {trait.effect && (
                <div>
                  <h3>Efeito</h3>
                  <GameText text={trait.effect} />
                </div>
              )}
            </div>
          </section>
        )}
      </div>
    </article>
  );
};

export default Devotion;
