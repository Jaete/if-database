import type { IPublicPlayer } from '@/db/players/publicFields';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { formatModifier } from '@/lib/stats';
import Portrait from '@/components/Portrait';
import { DASH, formatMeters } from '../sheetData';
import HeaderHandles from './handles';
import { useEditing } from '../EditingContext';
import EditableText from '../EditableText';
import { useCatalogRequest } from '../CatalogLayerContext';
import ChooserField from '../ChooserField';
import { useRaceChoice } from '../useRaceChoice';
import { useSpeed } from '../useSpeed';
import AcCell from '../AcCell';
import XpBlock from '../XpBlock';
import LevelUpPill from '../LevelUpPill';
import ManaRule from './ManaRule';
import { noveltyActive } from '@/lib/levelUp';
import { divineSwim } from '@/lib/pantheon/divineGrants';
import { useLevelUp } from '../LevelUpContext';
import type { ScreenId } from '../sheetData';

interface IProps {
  player: IPublicPlayer;
  onOpenScreen: (id: ScreenId) => void;
}

const Header = ({ player, onOpenScreen }: IProps) => {
  const handles = useCssHandles(HeaderHandles);
  const { editable, value, setField, isDirtyUnder } = useEditing();
  const { lineage, abilities: raceAbilities } = useRaceChoice();
  const { speed, reasons } = useSpeed(player, raceAbilities);
  const catalog = useCatalogRequest();
  const { access, progress } = useLevelUp();
  const { combat, chi, senses } = player;
  const novelty = (key: string) =>
    access.isOwner &&
    (player.novelties ?? []).some((n) => n.key === key && noveltyActive(n));

  const eyebrow = [
    player.kingdom,
    player.ownerUsername && `jogador ${player.ownerUsername}`,
  ]
    .filter(Boolean)
    .join(' · ');

  // The epithet is edited in Crônica; here it is only shown (wide bands).
  const draftEpithet = value('subtitle');
  const epithet =
    typeof draftEpithet === 'string' ? draftEpithet : player.subtitle;

  const hasChi = editable || (!!chi && (chi.max > 0 || chi.current > 0));
  const hasChiBar = !!chi && chi.max > 0;
  const { mana, classSheet } = player;
  // Only a class 2.0 archetype gives Mana; the staff may add it by hand.
  const hasMana = editable ? value('mana.max') !== undefined : !!mana;
  const addsMana = editable && !hasMana && !!classSheet;
  // Only a class with a faith rule has it; what is stored may be absent.
  const faith = classSheet?.faith;
  const faithMax = faith
    ? editable
      ? Number(value('faith.max') ?? faith.ruleMax)
      : faith.max
    : 0;
  const faithCurrent = faith
    ? editable
      ? Number(value('faith.current') ?? faith.current)
      : faith.current
    : 0;
  const fragments = classSheet?.fragments;
  const fragmentsMax = fragments
    ? editable
      ? Number(value('fragments.max') ?? fragments.ruleMax)
      : fragments.max
    : 0;
  const fragmentsCurrent = fragments
    ? editable
      ? Number(value('fragments.current') ?? fragments.current)
      : fragments.current
    : 0;
  const manaRatio =
    mana && mana.max > 0
      ? Math.min(1, Math.max(0, mana.current / mana.max))
      : 0;
  // An emptied field keeps what was there.
  const writeKeep = (path: string) => (next: string | number | undefined) => {
    if (next !== undefined) setField(path, next);
  };
  const hpValue = combat?.hp?.value;
  // The schema only stores max HP, so the bar is always full.
  const hasHpBar = typeof hpValue === 'number' && hpValue > 0;
  const chiRatio = hasChiBar
    ? Math.min(1, Math.max(0, chi.current / chi.max))
    : 0;

  const speedNote = speed.note || (speed.walk !== undefined ? 'caminhada' : '');
  const swim = divineSwim(player.divine, speed);
  const speedExtras = [
    speed.fly && `voo ${formatMeters(speed.fly)}`,
    swim &&
      `natação ${formatMeters(swim)}${swim === speed.swim ? '' : ' (Traço Divino)'}`,
    speed.climb && `escalada ${formatMeters(speed.climb)}`,
    speed.burrow && `escavação ${formatMeters(speed.burrow)}`,
    ...reasons,
  ].filter(Boolean);

  const bar = (
    ratio: number,
    label: string,
    now: number,
    max: number,
    variant?: 'hp'
  ) => (
    <div
      className={handles.sheetBar}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={now}
    >
      <i
        className={`${handles.sheetBarFill}${
          variant ? ` ${handles.sheetBarFill}--${variant}` : ''
        }`}
        style={{ transform: `scaleX(${ratio})` }}
      />
    </div>
  );

  return (
    <header className={handles.sheetHud}>
      <Portrait
        image={player.image}
        name={player.name}
        badge={player.level !== undefined ? `Nv ${player.level}` : undefined}
        ready={access.isOwner && progress.pending > 0}
      />

      <div className={handles.sheetWho}>
        {eyebrow && <span className={handles.sheetEyebrow}>{eyebrow}</span>}
        <h1 className={handles.sheetName}>
          <EditableText path="name" label="Nome">
            {player.name}
          </EditableText>
        </h1>
        <div className={handles.sheetLine}>
          {editable ? (
            <ChooserField
              label="Classe"
              value={String(value('class') ?? '')}
              previous={player.class}
              pending={isDirtyUnder('classId') || isDirtyUnder('class')}
              onOpen={() => catalog.open({ kind: 'class' })}
            />
          ) : (
            <EditableText path="class" label="Classe">
              {player.class}
            </EditableText>
          )}{' '}
          <span className={handles.sheetLineMuted}>·</span>{' '}
          {lineage ? (
            // Ligada ao códice, a raça deixa de ser texto: em leitura é o link
            // para a página dela, em edição abre o seletor.
            editable ? (
              <ChooserField
                label="Raça"
                value={lineage.label}
                previous={player.lineage?.label ?? player.race}
                pending={isDirtyUnder('raceId') || isDirtyUnder('raceChoice')}
                warn={
                  lineage.incomplete || lineage.issues.length > 0
                    ? 'incompleta'
                    : undefined
                }
                onOpen={() =>
                  catalog.open({
                    kind: 'race',
                    focus: lineage.mixed ? 'mixed' : 'current',
                  })
                }
              />
            ) : (
              <a
                className={handles.sheetLineLink}
                href={`/embed/races/${lineage.slug}`}
                target="_blank"
                rel="noreferrer"
              >
                {lineage.label}
              </a>
            )
          ) : editable ? (
            <ChooserField
              label="Raça"
              value={String(value('race') ?? '')}
              previous={player.race}
              pending={isDirtyUnder('raceId') || isDirtyUnder('raceChoice')}
              onOpen={() => catalog.open({ kind: 'race' })}
            />
          ) : (
            <EditableText path="race" label="Raça">
              {player.race}
            </EditableText>
          )}
        </div>
        {novelty('lvl') && (
          <span>
            <LevelUpPill tone="novo">novo nível</LevelUpPill>
          </span>
        )}
        {epithet && <span className={handles.sheetEpithetHud}>{epithet}</span>}
        <XpBlock ownerName={player.ownerUsername} onOpenScreen={onOpenScreen} />
      </div>

      <div
        className={`${handles.sheetResources}${
          hasMana || addsMana || (hasChi && (faith || fragments))
            ? ` ${applyModifiers(handles.sheetResources, 'three')}`
            : ''
        }`}
      >
        <div className={handles.sheetResource}>
          <span className={handles.sheetResourceKey}>HP</span>
          <span className={handles.sheetResourceValue}>
            <EditableText
              path="combat.hp.value"
              label="Pontos de vida"
              as="number"
            >
              {combat?.hp?.value ?? DASH}
            </EditableText>
          </span>
          {hasHpBar && bar(1, 'Vida máxima', hpValue, hpValue, 'hp')}
          {novelty('hp') && <LevelUpPill tone="novo">vida maior</LevelUpPill>}
          {(editable || combat?.hp?.formula) && (
            <span className={handles.sheetResourceFormula}>
              <EditableText
                path="combat.hp.formula"
                label="Fórmula dos pontos de vida"
                placeholder="Fórmula"
              >
                {combat?.hp?.formula}
              </EditableText>
            </span>
          )}
        </div>
        {hasChi && (
          <div className={handles.sheetResource}>
            <span className={handles.sheetResourceKey}>Chi</span>
            <span className={handles.sheetResourceValue}>
              <EditableText path="chi.current" label="Chi atual" as="number">
                {chi?.current}
              </EditableText>
              <small className={handles.sheetResourceTotal}>
                {' / '}
                <EditableText path="chi.max" label="Chi máximo" as="number">
                  {chi?.max}
                </EditableText>
              </small>
            </span>
            {hasChiBar && chi && bar(chiRatio, 'Chi', chi.current, chi.max)}
          </div>
        )}
        {hasMana && (
          <div className={handles.sheetResource}>
            <span className={handles.sheetResourceKey}>Mana</span>
            <span className={handles.sheetResourceValue}>
              <EditableText
                path="mana.current"
                label="Mana atual"
                as="number"
                onWrite={writeKeep('mana.current')}
              >
                {mana?.current}
              </EditableText>
              <small className={handles.sheetResourceTotal}>
                {' / '}
                <EditableText
                  path="mana.max"
                  label="Mana máxima"
                  as="number"
                  onWrite={writeKeep('mana.max')}
                >
                  {mana?.max}
                </EditableText>
              </small>
            </span>
            {!!mana &&
              mana.max > 0 &&
              bar(manaRatio, 'Mana', mana.current, mana.max)}
            {editable && classSheet && (
              <ManaRule
                key={String(player.updatedAt)}
                playerId={String(player._id)}
                max={Number(value('mana.max'))}
                onApply={(rule) => setField('mana.max', rule)}
              />
            )}
          </div>
        )}
        {faith && (
          <div className={handles.sheetResource}>
            <span className={handles.sheetResourceKey}>Fé</span>
            <span className={handles.sheetResourceValue}>
              <EditableText
                path="faith.current"
                label="Fé atual"
                as="number"
                placeholder={String(faith.current)}
                onWrite={writeKeep('faith.current')}
              >
                {faith.current}
              </EditableText>
              <small className={handles.sheetResourceTotal}>
                {' / '}
                <EditableText
                  path="faith.max"
                  label="Fé máxima"
                  as="number"
                  placeholder={String(faith.ruleMax)}
                >
                  {faith.max}
                </EditableText>
              </small>
            </span>
            {faithMax > 0 &&
              bar(
                Math.min(1, faithCurrent / faithMax),
                'Fé',
                Math.min(faithCurrent, faithMax),
                faithMax
              )}
            {editable && faithMax !== faith.ruleMax && (
              <span className={handles.sheetResourceNote}>
                Pela regra seria {faith.ruleMax}.{' '}
                <button
                  type="button"
                  className={handles.sheetResourceRule}
                  onClick={() => setField('faith.max', undefined)}
                >
                  Voltar ao da regra
                </button>
              </span>
            )}
            {editable && faithCurrent !== faithMax && (
              <span className={handles.sheetResourceNote}>
                <button
                  type="button"
                  className={handles.sheetResourceRule}
                  onClick={() => setField('faith.current', faithMax)}
                >
                  Voltar ao máximo
                </button>
              </span>
            )}
          </div>
        )}
        {fragments && (
          <div className={handles.sheetResource}>
            <span className={handles.sheetResourceKey}>Fragmentos</span>
            <span className={handles.sheetResourceValue}>
              <EditableText
                path="fragments.current"
                label="Fragmentos Temporais atuais"
                as="number"
                placeholder={String(fragments.current)}
                onWrite={writeKeep('fragments.current')}
              >
                {fragments.current}
              </EditableText>
              <small className={handles.sheetResourceTotal}>
                {' / '}
                <EditableText
                  path="fragments.max"
                  label="Máximo de Fragmentos Temporais"
                  as="number"
                  placeholder={String(fragments.ruleMax)}
                >
                  {fragments.max}
                </EditableText>
              </small>
            </span>
            {fragmentsMax > 0 &&
              bar(
                Math.min(1, fragmentsCurrent / fragmentsMax),
                'Fragmentos Temporais',
                Math.min(fragmentsCurrent, fragmentsMax),
                fragmentsMax
              )}
            <span className={handles.sheetResourceNote}>
              {fragments.usesPerRound > 1
                ? `${fragments.usesPerRound} usos por rodada, sem repetir a habilidade.`
                : '1 uso por rodada.'}{' '}
              Voltam no Descanso Longo.
            </span>
            {editable && fragmentsMax !== fragments.ruleMax && (
              <span className={handles.sheetResourceNote}>
                Pela regra seria {fragments.ruleMax}.{' '}
                <button
                  type="button"
                  className={handles.sheetResourceRule}
                  onClick={() => setField('fragments.max', undefined)}
                >
                  Voltar ao da regra
                </button>
              </span>
            )}
            {editable && fragmentsCurrent !== fragmentsMax && (
              <span className={handles.sheetResourceNote}>
                <button
                  type="button"
                  className={handles.sheetResourceRule}
                  onClick={() => setField('fragments.current', fragmentsMax)}
                >
                  Descanso Longo: recuperar tudo
                </button>
              </span>
            )}
          </div>
        )}
        {addsMana && (
          <button
            type="button"
            className={handles.sheetResourceAdd}
            onClick={() => {
              setField('mana.current', 0);
              setField('mana.max', 0);
            }}
          >
            Dar reserva de Mana
          </button>
        )}
      </div>

      <div className={handles.sheetStrip}>
        <div
          className={`${handles.sheetStripCell} ${applyModifiers(handles.sheetStripCell, 'ca')}`}
        >
          <AcCell player={player} />
        </div>
        <div className={handles.sheetStripCell}>
          <span className={handles.sheetStripKey}>Velocidade</span>
          <span className={handles.sheetStripValue}>
            <EditableText
              path="combat.speed.walk"
              label="Velocidade de caminhada, em metros"
              as="number"
            >
              {speed.walk !== undefined ? formatMeters(speed.walk) : DASH}
            </EditableText>
          </span>
          {(editable || speedNote || speedExtras.length > 0) && (
            <span className={handles.sheetStripNote}>
              <EditableText
                path="combat.speed.note"
                label="Observação da velocidade"
                placeholder="Observação"
              >
                {speedNote}
              </EditableText>
              {speedExtras.length > 0 &&
                `${editable || speedNote ? ' · ' : ''}${speedExtras.join(' · ')}`}
            </span>
          )}
        </div>
        <div className={handles.sheetStripCell}>
          <span className={handles.sheetStripKey}>Proficiência</span>
          <span className={handles.sheetStripValue}>
            <EditableText
              path="proficiencyBonus"
              label="Bônus de proficiência"
              as="number"
            >
              {player.proficiencyBonus !== undefined
                ? formatModifier(player.proficiencyBonus)
                : DASH}
            </EditableText>
          </span>
          <span className={handles.sheetStripNote}>bônus</span>
        </div>
        <div className={handles.sheetStripCell}>
          <span className={handles.sheetStripKey}>Percepção</span>
          <span className={handles.sheetStripValue}>
            <EditableText
              path="senses.passivePerception"
              label="Percepção passiva"
              as="number"
            >
              {senses?.passivePerception ?? DASH}
            </EditableText>
          </span>
          <span className={handles.sheetStripNote}>passiva</span>
        </div>
      </div>
    </header>
  );
};

export default Header;
