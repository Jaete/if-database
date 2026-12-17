'use client';

import type { IAdventureParticipantView } from '@/services/adventure.service';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { xpAmountLabel } from '@/lib/adventureFormat';
import { AlertIcon, CheckIcon, ClockIcon } from '../../Icons';
import AdventurePortrait from '../../AdventurePortrait';
import ParticipantListHandles from './handles';

interface IProps {
  participants: IAdventureParticipantView[];
  finished: boolean;
  /** Returns true when the forum opened the sheet (the link must not navigate). */
  onOpenSheet: (playerId: string) => boolean;
}

function xpLine(p: IAdventureParticipantView) {
  if (p.xpStatus === 'failed') {
    return {
      text: xpAmountLabel(p.xpAwarded ?? 0, 'failed'),
      tone: 'error' as const,
      icon: <AlertIcon />,
    };
  }
  if (p.xpStatus === 'granted' && p.xpAwarded !== undefined) {
    return p.xpAwarded > 0
      ? {
          text: xpAmountLabel(p.xpAwarded, 'granted'),
          tone: undefined,
          icon: <CheckIcon />,
        }
      : { text: 'sem XP', tone: 'none' as const, icon: null };
  }
  return {
    text: xpAmountLabel(p.xpAwarded ?? 0, 'pending'),
    tone: 'warn' as const,
    icon: <ClockIcon />,
  };
}

/** The group, as one horizontal card per character. */
const ParticipantList = ({ participants, finished, onOpenSheet }: IProps) => {
  const handles = useCssHandles(ParticipantListHandles);
  return (
    <>
      <p className={handles.adventureSectionLabel}>
        {finished ? 'Grupo e XP' : 'Grupo'}
        {!finished && (
          <em className={handles.adventureSectionCount}>
            {participants.length}
          </em>
        )}
      </p>
      <ul className={handles.adventureParty} role="list">
        {participants.map((p) => {
          const xp = finished ? xpLine(p) : null;
          return (
            <li key={p.player._id}>
              <a
                className={handles.adventureCard}
                href={`/embed/jogador/${p.player._id}`}
                target="_blank"
                rel="noopener"
                title={`Abrir a ficha de ${p.player.name}`}
                onClick={(e) => {
                  if (onOpenSheet(p.player._id)) e.preventDefault();
                }}
              >
                <AdventurePortrait
                  name={p.player.name}
                  image={p.player.image}
                  size="md"
                />
                <span className={handles.adventureCardText}>
                  <span className={handles.adventureCardName}>
                    {p.player.name}
                  </span>
                  <span className={handles.adventureCardClass}>
                    {p.player.class} · Nv {p.player.level}
                    {p.player.ownerUsername && (
                      <>
                        {' · jogador '}
                        <b>{p.player.ownerUsername}</b>
                      </>
                    )}
                  </span>
                  {xp && (
                    <span
                      className={`${handles.adventureCardXp}${
                        xp.tone
                          ? ` ${applyModifiers(handles.adventureCardXp, xp.tone)}`
                          : ''
                      }`}
                    >
                      {xp.icon}
                      {xp.text}
                    </span>
                  )}
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </>
  );
};

export default ParticipantList;
