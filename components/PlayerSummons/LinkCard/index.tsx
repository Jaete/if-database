'use client';

import type { IPlayerSummonView } from '@/db/playerSummons/playerSummon';
import type IPlayer from '@/db/players/player';
import type { TSpeedMode } from '@/db/summons/summon';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import {
  formulaNumber,
  type IInvokerContext,
  type TFormulaResult,
} from '@/lib/summon/formula';
import { formulaReading, resolveSummon } from '@/lib/summon/resolve';
import AbilityCard from '@/components/AbilityCard';
import FormulaValue from '@/components/FormulaValue';
import InfoRow from '@/components/InfoRow';
import InlineNotice from '@/components/InlineNotice';
import EyeOffIcon from '@/components/Icons/EyeOffIcon';
import LockIcon from '@/components/Icons/LockIcon';
import SummonPortraitIcon from '@/components/Icons/SummonPortraitIcon';
import { originMismatch } from '../origin';
import type { TLinkDialogKind } from '../LinkDialog';
import LinkCardHandles from './handles';

interface IProps {
  link: IPlayerSummonView;
  player: IPlayer;
  invoker: IInvokerContext;
  isStaff: boolean;
  canWrite: boolean;
  /** Set when another card has the same name: tells their buttons apart. */
  ordinal?: number;
  onView: () => void;
  onAction: (kind: TLinkDialogKind) => void;
}

/** Walking needs no name. */
const SPEED_NAMES: Record<TSpeedMode, string> = {
  walk: '',
  fly: 'voo ',
  swim: 'nado ',
  climb: 'escalar ',
  burrow: 'escavação ',
};

const LinkCard = ({
  link,
  player,
  invoker,
  isStaff,
  canWrite,
  ordinal,
  onView,
  onAction,
}: IProps) => {
  const handles = useCssHandles(LinkCardHandles);
  const { summon } = link;
  const who = link.name || summon.name;
  const use = link.category ?? 'summon';
  // Null when the form was removed meanwhile: the creature is still listed.
  const resolved = resolveSummon(summon, link.formId, invoker, use);
  const image = link.image || resolved?.form.image;
  // The origin says who invokes the species; it is not about animals.
  const warning =
    isStaff && use === 'summon' ? originMismatch(player, summon) : '';
  // Staff only: the link is on a form the player does not know about.
  const seen =
    isStaff && link.playerFormId
      ? summon.forms.find((f) => f.id === link.playerFormId)
      : undefined;
  const notes = [
    ['Responsável:', link.caretaker],
    ['Treinamento:', link.training],
    ['Criação:', link.raising],
  ].filter(([, text]) => !!text);
  const modes = Object.entries(resolved?.speed ?? {}) as [
    TSpeedMode,
    TFormulaResult,
  ][];
  // Plain numbers fit in one line; a formula needs its own.
  const plainSpeed = modes.every(
    ([, r]) => r.state === 'number' && r.text === formulaNumber(r.value)
  );

  const button = (label: string, onClick: () => void, modifier?: string) => (
    <button
      type="button"
      className={`${handles.playerSummonButton}${modifier ? ` ${applyModifiers(handles.playerSummonButton, modifier)}` : ''}`}
      aria-label={`${label}: ${who}${ordinal ? `, ${ordinal}º vínculo` : ''}`}
      onClick={onClick}
    >
      {label}
    </button>
  );

  return (
    <div className={handles.playerSummonCard} data-link={link._id}>
      <AbilityCard
        footer={
          <>
            <div className={handles.playerSummonHead}>
              <span className={handles.playerSummonThumb}>
                {image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={image} alt="" />
                ) : (
                  <SummonPortraitIcon />
                )}
              </span>
              <span>
                <strong className={handles.playerSummonName}>{who}</strong>
                <span className={handles.playerSummonMeta}>
                  Espécie: {summon.name}
                  {summon.status === 'draft' && ' (rascunho)'}
                </span>
                <span className={handles.playerSummonMeta}>
                  Forma: {resolved?.form.name ?? 'não encontrada'}
                </span>
              </span>
            </div>
            {seen && (
              <div className={handles.playerSummonSees}>
                <EyeOffIcon />
                <p>
                  <b>O jogador vê: {seen.name}.</b> {resolved?.form.name} está
                  oculta, então ele não sabe desta forma.
                </p>
              </div>
            )}
            {(resolved || notes.length > 0) && (
              <div className={handles.playerSummonRows}>
                {resolved?.hp && (
                  <InfoRow label="PV máximos:">
                    <FormulaValue result={resolved.hp.value} hasInvoker />
                  </InfoRow>
                )}
                {resolved?.ac && (
                  <InfoRow label="CA:">
                    <FormulaValue result={resolved.ac.value} hasInvoker />
                  </InfoRow>
                )}
                {(modes.length > 0 || resolved?.speedNote) && (
                  <InfoRow label="Deslocamento:">
                    {plainSpeed
                      ? modes
                          .map(
                            ([mode, result]) =>
                              `${SPEED_NAMES[mode]}${formulaReading(result)} m`
                          )
                          .join(', ')
                      : modes.map(([mode, result]) => (
                          <span
                            key={mode}
                            className={handles.playerSummonSpeed}
                          >
                            {SPEED_NAMES[mode]}
                            <FormulaValue result={result} unit="m" hasInvoker />
                          </span>
                        ))}
                    {resolved?.speedNote &&
                      (modes.length
                        ? ` (${resolved.speedNote})`
                        : resolved.speedNote)}
                  </InfoRow>
                )}
                {notes.map(([label, text]) => (
                  <InfoRow key={label} label={label} pre>
                    {text}
                  </InfoRow>
                ))}
              </div>
            )}
            {isStaff && link.notes && (
              <div className={handles.playerSummonStaffNote}>
                <b>
                  <LockIcon />
                  Só a staff vê
                </b>
                <p>{link.notes}</p>
              </div>
            )}
            {warning && (
              <div className={handles.playerSummonWarn}>
                <InlineNotice tone="info">
                  {warning} O vínculo continua valendo.
                </InlineNotice>
              </div>
            )}
            <div className={handles.playerSummonActions}>
              {button('Ver espécie', onView)}
              {canWrite && (
                <>
                  {button('Editar vínculo', () => onAction('edit'))}
                  {button('Desvincular', () => onAction('unlink'), 'danger')}
                </>
              )}
            </div>
          </>
        }
      />
    </div>
  );
};

export default LinkCard;
