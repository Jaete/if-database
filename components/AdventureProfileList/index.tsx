'use client';

import type { IUserAdventure } from '@/services/adventure.service';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import {
  characterCount,
  forumTopicUrl,
  formatAdventureDate,
  topicLabel,
  lootStateLabel,
  payoutState,
  xpAmountLabel,
} from '@/lib/adventureFormat';
import AdventurePortrait from '../AdventurePortrait';
import AdventureProfileListHandles from './handles';
import '@/styles/components/adventureProfileList.scss';

interface IProps {
  adventures: IUserAdventure[];
  forumOrigin?: string;
}

/** Read-only list of the adventures of a forum member, shown in their profile. */
const AdventureProfileList = ({ adventures, forumOrigin }: IProps) => {
  const handles = useCssHandles(AdventureProfileListHandles);

  const asNarrator = adventures.filter((a) => a.asNarrator);
  const asPlayer = adventures.filter(
    (a) => !a.asNarrator && a.myCharacters.length > 0
  );

  const title = (a: IUserAdventure) => {
    const label = topicLabel(a.forumTopicId, a.topicTitle);
    const href = forumTopicUrl(forumOrigin, a.forumTopicId);
    return href ? (
      <a
        className={handles.adventureProfileLink}
        href={href}
        target="_top"
        title={label}
      >
        <span className={handles.adventureProfileLinkText}>{label}</span>
      </a>
    ) : (
      <span className={handles.adventureProfileLink} title={label}>
        <span className={handles.adventureProfileLinkText}>{label}</span>
      </span>
    );
  };

  const row = (a: IUserAdventure) => {
    const finished = a.status === 'finished';
    const when = formatAdventureDate(a.finishedAt);
    const gained = a.myCharacters.reduce((n, c) => n + (c.xpAwarded ?? 0), 0);
    // XP not delivered yet is said in words, never left out: the amount
    // stays the same, only its state changes.
    // Items and gil count too: a sheet is undelivered while any part is.
    const undelivered = a.myCharacters.filter((c) => {
      const state = payoutState(c);
      return state === 'pending' || state === 'failed';
    });
    const worst = undelivered.some((c) => payoutState(c) === 'failed')
      ? 'failed'
      : 'pending';
    const planned = undelivered.reduce((n, c) => n + (c.xpPlanned ?? 0), 0);
    const sub = [
      !a.asNarrator && `narrador ${a.narrator.username}`,
      finished && `finalizada${when ? ` em ${when}` : ''}`,
      finished &&
        !a.asNarrator &&
        gained > 0 &&
        xpAmountLabel(gained, 'granted'),
      finished &&
        !a.asNarrator &&
        undelivered.length > 0 &&
        (planned > 0 ? xpAmountLabel(planned, worst) : lootStateLabel(worst)),
    ].filter(Boolean);
    return (
      <li key={a.forumTopicId} className={handles.adventureProfileRow}>
        <div className={handles.adventureProfileRowTop}>
          {title(a)}
          {a.asNarrator && (
            <span className={handles.adventureProfileCount}>
              {characterCount(a.participants.length)}
            </span>
          )}
        </div>
        {sub.length > 0 && (
          <div className={handles.adventureProfileSub}>{sub.join(' · ')}</div>
        )}
        {!a.asNarrator && (
          <ul className={handles.adventureProfileMini} role="list">
            {a.myCharacters.map(({ player }) => (
              <li key={player._id} className={handles.adventureProfileMiniItem}>
                <AdventurePortrait
                  name={player.name}
                  image={player.image}
                  size="sm"
                />
                <b className={handles.adventureProfileMiniName}>
                  {player.name}
                </b>
                <span className={handles.adventureProfileMiniMeta}>
                  {player.class} · Nv {player.level}
                </span>
              </li>
            ))}
          </ul>
        )}
      </li>
    );
  };

  const section = (heading: string, list: IUserAdventure[]) => {
    const active = list.filter((a) => a.status === 'active');
    const done = list.filter((a) => a.status === 'finished');
    return (
      <section className={handles.adventureProfileSection}>
        <h3 className={handles.adventureProfileHeading}>
          {heading} <em>{list.length}</em>
        </h3>
        {active.length > 0 && <ul role="list">{active.map(row)}</ul>}
        {done.length > 0 && (
          <details className={`${handles.adventureProfileDone}`}>
            <summary className={handles.adventureProfileDoneSummary}>
              {done.length} {done.length === 1 ? 'finalizada' : 'finalizadas'}
            </summary>
            <ul role="list">{done.map(row)}</ul>
          </details>
        )}
      </section>
    );
  };

  const both = asNarrator.length > 0 && asPlayer.length > 0;

  return (
    <div className={handles.adventureProfile}>
      <h2 className={handles.adventureProfileTitle}>Aventuras</h2>
      {asNarrator.length + asPlayer.length === 0 ? (
        <p className={handles.adventureProfileEmpty}>
          <span className={handles.adventureProfileOrnament} aria-hidden="true">
            ◆
          </span>
          Nenhuma aventura ainda
        </p>
      ) : (
        <div
          className={`${handles.adventureProfileGrid}${
            both
              ? ''
              : ` ${applyModifiers(handles.adventureProfileGrid, 'single')}`
          }`}
        >
          {asNarrator.length > 0 && section('Como narrador', asNarrator)}
          {asPlayer.length > 0 && section('Como jogador', asPlayer)}
        </div>
      )}
    </div>
  );
};

export default AdventureProfileList;
