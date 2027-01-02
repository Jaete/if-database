'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { sheetSounds } from '@/lib/sheetSounds';
import type { WizardStepId } from '@/lib/creation';
import { BUILDER_PARTS, type TBuilderPart } from '@/lib/hybrid/builder';
import { hybridPointsOf } from '@/lib/hybrid/rules';
import { ATTRIBUTE_CAP, ATTRIBUTE_LABELS } from '@/lib/levelUp';
import { isMixed } from '@/lib/raceRules';
import { AlertIcon, ClassSigilIcon, CheckIcon } from '../../Icons';
import LevelUpButton from '@/components/LevelUpButton';
import Spinner from '@/components/Spinner';
import LevelUpPill from '../LevelUpPill';
import SoundButton from '../SoundButton';
import CatalogLayerHost from '../CatalogLayerHost';
import { useCatalogRequest } from '../CatalogLayerContext';
import { useCreation, type CreationPayload } from '../CreationContext';
import LevelUpViewHandles from '../LevelUpView/handles';
import CreationEditingBridge from './CreationEditingBridge';
import AttributesStep from './AttributesStep';
import ClassStep from './ClassStep';
import EquipmentStep from './EquipmentStep';
import HistoryStep from './HistoryStep';
import IdentityStep from './IdentityStep';
import Level1Step from './Level1Step';
import OriginStep from './OriginStep';
import RaceStep from './RaceStep';
import ReviewStep from './ReviewStep';
import SkillsStep from './SkillsStep';
import SpellsStep from './SpellsStep';
import SubmitDialog from './SubmitDialog';
import KitLocked from './KitLocked';
import KitTechniqueStep from './KitTechniqueStep';
import {
  chosenExtra,
  chosenByName,
  chosenItem,
  declinedGrant,
  heldTechniques,
  kitRows,
  kitViewOf,
  skipsSpells,
  techniqueName,
} from './kit';
import { derive } from './derive';
import CreationViewHandles from './handles';
import '@/styles/components/levelUp.scss';
import '@/styles/components/creation.scss';

interface IStepDef {
  id: WizardStepId;
  title: string;
  desc: string;
  done: boolean;
  /** Passo que a classe dispensa (magias de quem não conjura). */
  skip?: boolean;
  soft?: boolean;
}

const hasIssue = (data: CreationPayload, step: string) =>
  data.issues.some((i) => i.step === step && i.kind === 'required');

/**
 * A criação da ficha, numa tela própria sobre a ficha: os mesmos passos com ✓,
 * painel e detalhe da subida de nível. O rascunho vai para o servidor a cada
 * passo; sair e voltar continua de onde parou.
 */
const CreationView = () => {
  const handles = useCssHandles(LevelUpViewHandles);
  const own = useCssHandles(CreationViewHandles);
  const creation = useCreation();
  const { data, player, step, setStep, close, error, saving, unsaved } =
    creation;
  const catalogOpen = !!useCatalogRequest().request;
  const [askSubmit, setAskSubmit] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [racePart, setRacePart] = useState<TBuilderPart>('origens');
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    rootRef.current?.focus({ preventScroll: true });
  }, []);

  // Esc sai da tela, a menos que um diálogo ou o códice esteja por cima.
  const blocked = askSubmit;
  useEffect(() => {
    if (blocked || catalogOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [close, blocked, catalogOpen]);

  const go = useCallback(
    (to: WizardStepId) => {
      setStep(to);
      sheetSounds.play('pageTurn');
    },
    [setStep]
  );

  if (!data || !player) return null;
  const d = derive(data, player);
  const k = d.klass;
  // What the step shows was computed before the choice still on its way.
  const { recalculating } = creation;
  const linked =
    recalculating.race || recalculating.choice || recalculating.klass;
  const stale =
    step === 'raca'
      ? recalculating.race
      : step === 'classe'
        ? recalculating.klass
        : [
            'atributos',
            'nivel1',
            'tecnicas',
            'pericias',
            'magias',
            'revisao',
          ].includes(step) && linked;
  const staleText = !stale
    ? ''
    : creation.unsaved
      ? 'Esperando o servidor…'
      : step === 'raca'
        ? 'Aplicando a raça…'
        : step === 'classe'
          ? 'Aplicando a classe…'
          : 'Recalculando a ficha…';
  const casting = !!k?.caster;
  const { origin } = data;
  const sex = (player as { sex?: string }).sex;
  // Inside the race step the point-based Mestiço walks its own five parts.
  const building =
    step === 'raca' &&
    !creation.recalculating.race &&
    !!d.race &&
    isMixed(d.race) &&
    hybridPointsOf(d.race) !== null;
  const mixParts = BUILDER_PARTS.filter(
    (p) => creation.isStaff || p.id !== 'concessoes'
  );
  const partAt = mixParts.findIndex((p) => p.id === racePart);
  const nextPart = building ? mixParts[partAt + 1] : undefined;
  const prevPart = building ? mixParts[partAt - 1] : undefined;
  const goPart = (part: TBuilderPart) => {
    setRacePart(part);
    sheetSounds.play('pageTurn');
  };

  // Class 2.0: its own technique step, fixed equipment and no Gil roll.
  const is2 = !!k?.kit;
  const kit = kitViewOf(k);
  const kitPicks = data.creation.kit;
  const techniques = kit ? heldTechniques(kit, kitPicks) : [];
  const techniquesOpen = data.issues.some((i) => i.part === 'tecnicas');
  const level1Open = data.issues.some(
    (i) => i.step === 'nivel1' && !i.part && i.kind === 'required'
  );
  const items = kit
    ? kit.equipment.grants.filter(
        (g) =>
          chosenItem(kit, kitPicks, g.id) ||
          chosenByName(kit, kitPicks, g.id) ||
          declinedGrant(kit, kitPicks, g.id)
      ).length +
      kit.equipment.extraChoices.filter((c) => chosenExtra(kit, kitPicks, c.id))
        .length
    : 0;
  const level1Text = kit
    ? kitRows(kit, kitPicks)
        .filter((r) => r.step === 'nivel1')
        .map((r) => r.value)
        .filter(Boolean)
        .join(' · ')
    : '';

  const skills = d.classSkills.length;
  const spells = (player.playerSpellcasting?.spellLevels ?? []).flatMap((l) =>
    (l.spells ?? []).map(() => l.level)
  );

  const steps: IStepDef[] = [
    {
      id: 'identidade',
      title: 'Identidade',
      desc: String(player.name ?? '').trim() || 'Nome e retrato',
      done: !hasIssue(data, 'identidade'),
    },
    ...(origin.required
      ? [
          {
            id: 'origem' as const,
            title: 'Origem',
            desc: origin.pending
              ? 'Responder à oferta'
              : origin.city
                ? origin.city.name
                : origin.cleared
                  ? 'Removida pela staff'
                  : !sex
                    ? 'Depende do sexo'
                    : 'Rolar 1d10',
            done: !hasIssue(data, 'origem'),
          },
        ]
      : []),
    {
      id: 'raca',
      title: 'Raça',
      desc: recalculating.race
        ? 'aplicando…'
        : String(player.race ?? '') || 'Escolher no códice',
      done: !!d.race && !hasIssue(data, 'raca'),
    },
    {
      id: 'classe',
      title: 'Classe',
      desc: recalculating.klass
        ? 'aplicando…'
        : (k?.name ?? 'Escolher no códice'),
      done: !!k,
    },
    {
      id: 'atributos',
      title: 'Atributos',
      desc: d.over.length
        ? `${d.over.map((key) => ATTRIBUTE_LABELS[key][0]).join(', ')} passa de ${ATTRIBUTE_CAP}`
        : d.baseComplete
          ? Object.values(d.totals)
              .map((t) => t.total)
              .join(' · ')
          : data.creation.method
            ? 'Faltam valores'
            : 'Escolher o método',
      done: !hasIssue(data, 'atributos'),
    },
    {
      id: 'nivel1',
      title: 'Nível 1',
      desc: !k
        ? 'Depende da classe'
        : is2
          ? level1Text || 'Escolhas do nível 1'
          : d.hp !== null
            ? `${d.hp} de vida`
            : 'Vida e características',
      done:
        !!k && !(is2 ? level1Open : hasIssue(data, 'nivel1')) && d.hp !== null,
    },
    ...(is2
      ? [
          {
            id: 'tecnicas' as const,
            title: 'Técnicas',
            desc:
              (kit &&
                techniques.map((t) => techniqueName(kit, t)).join(', ')) ||
              'Escolher',
            done: !!kit && !techniquesOpen,
          },
        ]
      : []),
    {
      id: 'pericias',
      title: 'Perícias',
      desc: k
        ? `${skills} de ${k.skills.n ?? 'livre'} · idioma ${
            data.creation.extraLanguage ? 1 : 0
          }/1`
        : 'Depende da classe',
      done: !!k && !hasIssue(data, 'pericias'),
    },
    {
      id: 'magias',
      title: 'Magias',
      desc: !k
        ? 'Depende da classe'
        : !casting
          ? 'A classe não conjura no nível 1'
          : `${spells.filter((c) => c === 0).length}/${k.cantripsKnown} truques · ${spells.filter((c) => c !== 0).length}/${k.preparedLimit}`,
      done: !!k && !hasIssue(data, 'magias'),
      skip: !!k && !casting,
    },
    {
      id: 'equipamento',
      title: 'Equipamento',
      desc: is2
        ? kit
          ? `${items} de ${kit.equipment.grants.length + kit.equipment.extraChoices.length} itens`
          : 'Depende da classe'
        : String(player.equipment?.backpack ?? '').trim()
          ? 'Descrito'
          : 'Texto livre e gil',
      done: is2
        ? !!kit && !hasIssue(data, 'equipamento')
        : !!String(player.equipment?.backpack ?? '').trim(),
      soft: !is2,
    },
    {
      id: 'historia',
      title: 'História',
      desc: String(player.backstory ?? '').trim()
        ? 'Escrita'
        : 'Aparência, passado, narração',
      done: !!String(player.backstory ?? '').trim(),
      soft: true,
    },
    {
      id: 'revisao',
      title: 'Revisão',
      desc: data.issues.some((i) => i.kind === 'required')
        ? `Faltam ${data.issues.filter((i) => i.kind === 'required').length}`
        : 'Pronta para enviar',
      done: !data.issues.some((i) => i.kind === 'required'),
    },
  ];
  if (skipsSpells(k)) {
    const spellsAt = steps.findIndex((s) => s.id === 'magias');
    steps.splice(spellsAt, 1);
  }
  const at = Math.max(
    0,
    steps.findIndex((s) => s.id === step)
  );
  const required = steps.filter(
    (s) => !s.soft && s.id !== 'revisao' && !s.skip
  );
  const doneCount = required.filter((s) => s.done).length;
  const ready = !data.issues.some((i) => i.kind === 'required');
  const last = at === steps.length - 1;
  const returnNote =
    creation.status === 'returned'
      ? [...data.review].reverse().find((r) => r.kind === 'return')
      : undefined;

  const nextIndex = () => {
    let n = at + 1;
    while (steps[n]?.skip) n += 1;
    return n;
  };
  const prevIndex = () => {
    let n = at - 1;
    while (steps[n]?.skip) n -= 1;
    return n;
  };

  const renderStep = () => {
    switch (step) {
      case 'identidade':
        return <IdentityStep />;
      case 'origem':
        return <OriginStep onGo={go} />;
      case 'raca':
        return <RaceStep part={racePart} onPart={goPart} />;
      case 'classe':
        return <ClassStep />;
      case 'atributos':
        return (
          <AttributesStep
            onEditRace={() => {
              setRacePart('atributos');
              go('raca');
            }}
          />
        );
      case 'nivel1':
        return <Level1Step />;
      case 'tecnicas':
        // The class may have changed while this step was the current one.
        if (kit) return <KitTechniqueStep view={kit} />;
        return k?.kit?.locked ? (
          <KitLocked className={k.name} />
        ) : (
          <ClassStep />
        );
      case 'pericias':
        return <SkillsStep />;
      case 'magias':
        return <SpellsStep />;
      case 'equipamento':
        return <EquipmentStep />;
      case 'historia':
        return <HistoryStep />;
      default:
        return <ReviewStep onGo={go} />;
    }
  };

  return (
    <CreationEditingBridge>
      <div
        ref={rootRef}
        tabIndex={-1}
        className={handles.luView}
        role="dialog"
        aria-label="Criação da ficha, nível 1"
      >
        <div className={handles.luViewTop} inert={blocked || undefined}>
          <ClassSigilIcon className={handles.luViewEmblem} />
          <div className={handles.luViewHead}>
            <small>
              {player.ownerUsername}
              {unsaved ? (
                ' · não salvo · tentando de novo'
              ) : saving ? (
                <>
                  {' · '}
                  <Spinner /> salvando…
                </>
              ) : (
                ' · salvo no servidor'
              )}
            </small>
            <h2>
              Criação <span>Nível 1</span>
              {creation.status === 'returned' && (
                <LevelUpPill tone="warn">devolvida</LevelUpPill>
              )}
            </h2>
          </div>
          <div className={handles.luViewTopRight}>
            <SoundButton place="down" />
            <LevelUpButton variant="ghost" onClick={close}>
              Sair
            </LevelUpButton>
          </div>
        </div>
        {returnNote?.notes && (
          <section
            className={own.crReturned}
            aria-label="Ficha devolvida pela staff"
          >
            <AlertIcon className={own.crReturnedIcon} width={18} height={18} />
            <div className={own.crReturnedBody}>
              <h3 className={own.crReturnedTitle}>
                Ficha devolvida pela staff
              </h3>
              <p className={own.crReturnedBy}>Por {returnNote.by}</p>
              <p className={own.crReturnedText}>{returnNote.notes}</p>
            </div>
          </section>
        )}
        <div className={handles.luMain} inert={blocked || undefined}>
          <ol className={handles.luSteps} aria-label="Passos da criação">
            {steps.map((s, i) => (
              <li key={s.id}>
                <button
                  type="button"
                  className={`${handles.luStep}${
                    s.done && !s.skip ? ` ${handles.luStep}--done` : ''
                  }`}
                  aria-current={i === at ? 'step' : undefined}
                  onClick={() => go(s.id)}
                >
                  <span className={handles.luStepNum}>
                    {s.done && !s.skip ? (
                      <CheckIcon width={11} height={11} />
                    ) : (
                      i + 1
                    )}
                  </span>
                  <span className={handles.luStepTitle}>{s.title}</span>
                  <span className={handles.luStepDesc}>{s.desc}</span>
                </button>
              </li>
            ))}
            <li className={handles.luStepsFoot}>
              <span>Obrigatório</span>
              <span className={handles.luPips}>
                {required.map((s) => (
                  <i key={s.id} data-on={s.done || undefined} />
                ))}
              </span>
            </li>
          </ol>
          <div className={own.crStage}>
            <div className={own.crStageBody} inert={stale || undefined}>
              {renderStep()}
            </div>
            <p className={own.crStageNote} role="status">
              {stale && (
                <>
                  <Spinner /> {staleText}
                </>
              )}
            </p>
          </div>
        </div>
        <div className={handles.luFoot} inert={blocked || undefined}>
          <div className={handles.luFootProg}>
            {building ? (
              <span data-long>
                Raça, parte {partAt + 1} de {mixParts.length}
              </span>
            ) : (
              <>
                <span className={handles.luPips}>
                  {required.map((s) => (
                    <i key={s.id} data-on={s.done || undefined} />
                  ))}
                </span>
                <span>
                  <b>
                    {doneCount} de {required.length}
                  </b>{' '}
                  <span data-long>passos obrigatórios</span>
                </span>
              </>
            )}
          </div>
          <div className={handles.luFootActs}>
            {(at > 0 || prevPart) && (
              <LevelUpButton
                onClick={() =>
                  prevPart ? goPart(prevPart.id) : go(steps[prevIndex()].id)
                }
              >
                Voltar
              </LevelUpButton>
            )}
            {nextPart ? (
              <LevelUpButton
                variant="primary"
                size="lg"
                onClick={() => goPart(nextPart.id)}
              >
                Próximo: {nextPart.label}
              </LevelUpButton>
            ) : last ? (
              <LevelUpButton
                variant="primary"
                size="lg"
                className={handles.luSealBtn}
                disabled={!ready}
                busy={saving}
                onClick={() => {
                  creation.clearError();
                  setAskSubmit(true);
                  sheetSounds.play('paperSlide');
                }}
              >
                {creation.status === 'submitted'
                  ? 'Enviar de novo'
                  : 'Enviar para aprovação'}
              </LevelUpButton>
            ) : (
              <LevelUpButton
                variant={
                  step === 'origem' &&
                  (origin.pending || (!origin.city && !origin.cleared))
                    ? 'secondary'
                    : 'primary'
                }
                size="lg"
                onClick={() => go(steps[nextIndex()].id)}
              >
                {step === 'origem' && origin.pending ? (
                  'Decidir depois'
                ) : (
                  <>
                    {steps[nextIndex()].id === 'revisao'
                      ? 'Revisar'
                      : 'Próximo'}
                    : {steps[nextIndex()].title}
                  </>
                )}
              </LevelUpButton>
            )}
          </div>
        </div>
        {askSubmit && (
          <SubmitDialog
            busy={creation.busy}
            error={error}
            onCancel={() => setAskSubmit(false)}
            onConfirm={() => void creation.submit()}
          />
        )}
        {!askSubmit && (error || creation.canRetry) && (
          <div className={own.crErrorBar}>
            <p role="alert" className={handles.luError}>
              {error || 'A ficha não está atualizada.'}
            </p>
            {creation.canRetry && (
              <LevelUpButton
                busy={saving || retrying}
                onClick={async () => {
                  setRetrying(true);
                  await creation.retrySync();
                  setRetrying(false);
                }}
              >
                Tentar agora
              </LevelUpButton>
            )}
          </div>
        )}
      </div>
      <CatalogLayerHost inCreation />
    </CreationEditingBridge>
  );
};

export default CreationView;
