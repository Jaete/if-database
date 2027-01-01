'use client';

import { useId, useState, type ReactNode } from 'react';
import type { IKitTechniqueState } from '@/lib/levelUp';
import type { IClassViewPower } from '@/lib/classView/types';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { leadOf, norm } from '@/lib/classView/screen';
import {
  capitalize,
  KIND_INFO,
  KIND_ORDER,
  kindsOf,
  NO_ACTIVATION,
  usageSearchText,
} from '@/lib/classView/usage';
import { withoutPreamble } from '@/lib/classRules/sheetView';
import {
  judgeTechnique,
  type IDraftPick,
  type ISlotPick,
} from '@/lib/kitDraft';
import { sheetSounds } from '@/lib/sheetSounds';
import { useEscapeLayer } from '@/hooks/useEscapeLayer';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import ActivationLabel, { ActivationWatch } from '../../ActivationLabel';
import ClassDescription from '../../ClassDescription';
import Dropdown from '../../Dropdown';
import PowerUsage from '../../PowerUsage';
import SearchBox from '../../SearchBox';
import ToggleSwitch from '../../ToggleSwitch';
import LevelUpButton from '../../LevelUpButton';
import LevelUpPill from '../LevelUpPill';
import KitReasonField, { type IStaffPick } from '../KitReasonField';
import LevelUpViewHandles from '../LevelUpView/handles';
import LevelUpDetailHandles from '../LevelUpDetail/handles';
import { ActivationIcon, CheckIcon, CloseIcon, LockIcon } from '../../Icons';
import KitFlowHandles from './handles';

export type { IStaffPick };

interface IProps {
  slotLevel: number;
  catalog: IKitTechniqueState[];
  powers: IClassViewPower[];
  value: IDraftPick | null;
  /** Picks of every other slot. */
  others: ISlotPick[];
  freed?: IDraftPick[];
  archetypeId: string | null;
  /** Level choices still in the draft, by set: they may unlock an option. */
  chosen?: Record<string, string[]>;
  /** Label of the button that takes the technique being read. */
  action?: string;
  staff?: IStaffPick;
  /** A whole pick (option included), or `null` to empty the slot. */
  onChange: (pick: IDraftPick | null) => void;
  /** Heading and slot tabs, over the search. */
  head?: ReactNode;
  clearable?: boolean;
}

interface IEntry {
  power: IClassViewPower;
  state: IKitTechniqueState;
  why: string;
}

/**
 * The one technique picker: search, locked ones folded in groups with their
 * reason, and the reading with the option the technique asks for.
 */
const KitTechniquePicker = ({
  slotLevel,
  catalog,
  powers,
  value,
  others,
  freed,
  chosen,
  archetypeId,
  action = 'Escolher esta técnica',
  staff,
  onChange,
  head,
  clearable = true,
}: IProps) => {
  const handles = useCssHandles(KitFlowHandles);
  const lu = useCssHandles(LevelUpViewHandles);
  const reading = useCssHandles(LevelUpDetailHandles);
  const id = useId();
  const [query, setQuery] = useState('');
  const [activation, setActivation] = useState('');
  const [tag, setTag] = useState('');
  const [onlyFree, setOnlyFree] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [focus, setFocus] = useState<string>(value?.powerId ?? '');
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  // Option marked but not yet taken: the staff may still owe a reason.
  const [marked, setMarked] = useState('');
  // Only on the phone is the reading a sheet over the list.
  const narrow = useMediaQuery('(max-width: 749px)');
  useEscapeLayer(open && narrow, () => setOpen(false));

  /** Puts a technique on the reading; what was typed for another is dropped. */
  const read = (powerId: string) => {
    if (powerId !== focus) {
      setMarked('');
      setText('');
    }
    setFocus(powerId);
    setOpen(true);
  };

  const entries: (IEntry & { options?: ReturnType<typeof judgeTechnique> })[] =
    catalog.flatMap((state) => {
      const power = powers.find((p) => p.id === state.powerId);
      if (!power) return [];
      const judged = judgeTechnique(state, power, others, freed, chosen);
      return [{ power, state, why: judged.reasons.join(' '), options: judged }];
    });

  const q = norm(query);
  const shown = entries.filter(({ power, state }) => {
    return (
      (!activation || kindsOf(power).some((k) => k === activation)) &&
      (!tag || power.tags.includes(tag)) &&
      (!q ||
        norm(
          [
            power.name,
            leadOf(power),
            power.tags.join(' '),
            usageSearchText(power),
            state.archetypeName ?? '',
          ].join(' ')
        ).includes(q))
    );
  });
  const mine = ({ power, state }: IEntry) =>
    power.origin !== 'exclusive' || state.archetypeId === archetypeId;
  const free = shown
    .filter((e) => !e.why)
    .sort((a, b) => (b.power.level ?? 1) - (a.power.level ?? 1));
  const hide = onlyFree && !staff;
  const byLevel = (a: IEntry, b: IEntry) =>
    (a.power.level ?? 1) - (b.power.level ?? 1);
  const locked = hide
    ? []
    : shown.filter((e) => e.why && mine(e)).sort(byLevel);
  const foreign = hide ? [] : shown.filter((e) => e.why && !mine(e));

  const current = entries.find((e) => e.power.id === focus);
  const needsOption = (e: (typeof entries)[number]) =>
    !!e.options?.options?.length || e.state.freeText;

  const take = (e: (typeof entries)[number]) => {
    if (value?.powerId === e.power.id) {
      if (clearable) onChange(null);
      sheetSounds.play('unpick');
      return;
    }
    // A locked one, or one that asks for an option, is finished in the reading.
    if (needsOption(e) || e.why) {
      read(e.power.id);
      return;
    }
    onChange({ powerId: e.power.id });
    sheetSounds.play('pick');
  };

  const row = (e: (typeof entries)[number]) => {
    const { power, state, why } = e;
    const on = value?.powerId === power.id;
    return (
      <li
        key={power.id}
        className={handles.kfRow}
        data-locked={why ? true : undefined}
        data-on={on || undefined}
      >
        <button
          type="button"
          className={handles.kfRowBtn}
          aria-current={focus === power.id ? 'true' : undefined}
          onClick={() => read(power.id)}
        >
          <span className={handles.kfRowLevel} title={`Nível ${power.level}`}>
            {power.level ?? 1}
          </span>
          <span className={handles.kfRowText}>
            <b>{power.name}</b>
            {state.archetypeName && (
              <em className={handles.kfRowFrom}>{state.archetypeName}</em>
            )}
            {!why && <ActivationWatch usage={power} />}
            <span className={handles.kfRowLead}>
              {why || withoutPreamble(leadOf(power))}
            </span>
          </span>
          <span className={handles.kfRowUse}>
            <ActivationLabel usage={power} emptyText={NO_ACTIVATION} />
            {power.cost && (
              <span className={handles.kfRowCost}>{power.cost}</span>
            )}
          </span>
        </button>
        {why && !staff && !on ? (
          <span className={handles.kfPick} title={why}>
            <LockIcon />
          </span>
        ) : (
          <button
            type="button"
            className={handles.kfPick}
            aria-pressed={on}
            aria-label={`${on ? 'Tirar' : 'Escolher'} ${power.name}`}
            onClick={() => take(e)}
          >
            {on ? <CheckIcon /> : <i />}
          </button>
        )}
      </li>
    );
  };

  const group = (
    title: string,
    list: typeof entries,
    startOpen: boolean,
    note = ''
  ) =>
    list.length > 0 && (
      <details
        key={`${title}-${q ? 'q' : ''}`}
        className={handles.kfGroup}
        open={startOpen || !!q || undefined}
      >
        <summary>
          <b>{title}</b>
          <span>{list.length}</span>
          {note && <small>{note}</small>}
        </summary>
        <ul className={handles.kfRows}>{list.map(row)}</ul>
      </details>
    );

  const tags = [...new Set(entries.flatMap((e) => e.power.tags))].sort((a, b) =>
    a.localeCompare(b, 'pt-BR')
  );
  const filters = (activation ? 1 : 0) + (tag ? 1 : 0);
  const activations = KIND_ORDER.filter((kind) =>
    entries.some((e) => kindsOf(e.power).includes(kind))
  );
  const staffNote = staff ? 'A staff pode usar mesmo assim' : '';
  const reasonOk = !!staff?.reason.trim();

  const detail = () => {
    if (!current) {
      return (
        <p className={handles.kfMuted}>
          Toque em uma técnica para ler o texto completo.
        </p>
      );
    }
    const { power, state, why, options } = current;
    const on = value?.powerId === power.id;
    const usable = !why || !!staff;
    const facts: [string, string][] = power.requirements.length
      ? [['Requisito', power.requirements.join('; ')]]
      : [];
    const stored = on ? (value?.option ?? '') : '';
    const chosen = marked || stored;
    // A locked technique, or a locked option of a free one.
    const lockedOption = !!options?.options?.find((o) => o.id === marked)
      ?.locked;
    const override = !!why || lockedOption;
    const blocked = override && !reasonOk;
    const anyLock = !!why || !!options?.options?.some((o) => o.locked);
    return (
      <>
        <span className={reading.luDetailKind}>
          {power.origin === 'exclusive'
            ? `Exclusiva · ${state.archetypeName ?? ''}`
            : 'Técnica geral'}
          {` · nível ${power.level ?? 1}`}
        </span>
        <h4>{power.name}</h4>
        <PowerUsage usage={power} extra={facts} showNone />
        <ClassDescription
          text={withoutPreamble(power.description || power.summary || '')}
          tables={power.tables.map((t) => ({ headers: t.head, rows: t.rows }))}
        />
        {state.notes.map((n) => (
          <p key={n} className={handles.kfMuted}>
            {n}
          </p>
        ))}
        {why && (
          <p className={handles.kfReason}>
            <LockIcon />
            <span>{why}</span>
          </p>
        )}
        {staff && anyLock && <KitReasonField staff={staff} />}
        {usable && !!options?.options?.length && (
          <div
            className={handles.kfOpts}
            role="radiogroup"
            aria-label="Opção da técnica"
          >
            <b>Escolha uma opção</b>
            {options.options
              .filter((o) => staff || !o.outside)
              .map((o) => (
                <button
                  key={o.id}
                  type="button"
                  role="radio"
                  className={handles.kfOpt}
                  aria-checked={chosen === o.id}
                  aria-disabled={(o.locked && !staff) || undefined}
                  onClick={() => {
                    if (o.locked && !staff) return;
                    setMarked(o.id);
                    if ((why || o.locked) && !reasonOk) return;
                    if (o.id === stored) return;
                    onChange({ powerId: power.id, option: o.id });
                    sheetSounds.play('pick');
                  }}
                >
                  <span>{o.name}</span>
                  {(o.reason || o.note) && <small>{o.reason ?? o.note}</small>}
                </button>
              ))}
          </div>
        )}
        {usable && state.freeText && (
          <label className={handles.kfReasonField} htmlFor={`${id}-text`}>
            Opção da técnica
            <input
              id={`${id}-text`}
              type="text"
              maxLength={60}
              value={text || (on ? (value?.option ?? '') : '')}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
        )}
        <div className={handles.kfActs}>
          {on && (
            <>
              <LevelUpPill tone="ok">Nesta vaga</LevelUpPill>
              {clearable && (
                <LevelUpButton variant="ghost" onClick={() => onChange(null)}>
                  Tirar
                </LevelUpButton>
              )}
            </>
          )}
          {usable && state.freeText && (
            <LevelUpButton
              variant="primary"
              disabled={blocked || !text.trim()}
              onClick={() =>
                onChange({ powerId: power.id, option: text.trim() })
              }
            >
              {why ? 'Usar mesmo assim' : action}
            </LevelUpButton>
          )}
          {usable &&
            !state.freeText &&
            (options?.options?.length ? (
              override && marked && marked !== stored ? (
                <LevelUpButton
                  variant="primary"
                  disabled={blocked}
                  onClick={() =>
                    onChange({ powerId: power.id, option: marked })
                  }
                >
                  Usar mesmo assim
                </LevelUpButton>
              ) : (
                !on && (
                  <p className={handles.kfMuted}>
                    Escolha uma opção acima para aprender.
                  </p>
                )
              )
            ) : (
              !on && (
                <LevelUpButton
                  variant="primary"
                  disabled={blocked}
                  onClick={() => {
                    onChange({ powerId: power.id });
                    sheetSounds.play('pick');
                  }}
                >
                  {why ? 'Usar mesmo assim' : action}
                </LevelUpButton>
              )
            ))}
        </div>
      </>
    );
  };

  return (
    <div className={lu.luContent}>
      <div className={lu.luPane}>
        {head}
        <div className={handles.kfTools}>
          <SearchBox
            value={query}
            onChange={setQuery}
            label="Buscar técnica"
            placeholder="Nome, efeito ou palavra-chave"
          />
          {!staff && (
            <ToggleSwitch
              label="Só as que posso escolher"
              checked={onlyFree}
              onChange={setOnlyFree}
            />
          )}
          <button
            type="button"
            className={handles.kfLink}
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen((v) => !v)}
          >
            {filtersOpen
              ? 'Fechar filtros'
              : `Filtros${filters ? ` (${filters})` : ''}`}
          </button>
        </div>
        {filtersOpen && (
          <div className={handles.kfFilters}>
            <div className={handles.kfNarrow}>
              <Dropdown
                fit
                label="Ativação"
                value={activation}
                onChange={setActivation}
                options={[
                  { value: '', label: 'Qualquer ativação' },
                  ...activations.map((kind) => ({
                    value: kind,
                    label: KIND_INFO[kind].name,
                    hint: capitalize(KIND_INFO[kind].note),
                    mark: kind !== 'feature' && (
                      <ActivationIcon
                        kind={kind}
                        resources={['standard', 'movement']}
                      />
                    ),
                  })),
                ]}
              />
            </div>
            <div className={handles.kfNarrow}>
              <Dropdown
                fit
                label="Palavra-chave"
                value={tag}
                onChange={setTag}
                searchLabel="Buscar palavra-chave"
                options={[
                  { value: '', label: 'Qualquer palavra-chave' },
                  ...tags.map((t) => ({ value: t, label: t })),
                ]}
              />
            </div>
          </div>
        )}
        <div>
          {group('Pode escolher agora', free, true)}
          {free.length === 0 && (
            <p className={handles.kfEmpty}>
              {locked.length + foreign.length
                ? 'Nenhuma livre com essa busca. As travadas estão abaixo, com o motivo.'
                : 'Nenhuma técnica com essa busca.'}
            </p>
          )}
          {group(
            'Ainda travadas',
            locked,
            false,
            staffNote || 'O motivo está em cada uma'
          )}
          {group(
            archetypeId
              ? 'Exclusivas de outros arquétipos'
              : 'Exclusivas de arquétipo',
            foreign,
            false,
            staffNote ||
              (archetypeId
                ? 'Requerem outro arquétipo'
                : 'Abrem ao escolher o arquétipo')
          )}
        </div>
        <p className={handles.kfMuted}>Vaga do nível {slotLevel}.</p>
      </div>
      <aside
        className={`${reading.luDetail} ${handles.kfDetail}${
          open ? ` ${applyModifiers(handles.kfDetail, 'open')}` : ''
        }`}
        aria-live="polite"
      >
        <button
          type="button"
          className={handles.kfDetailClose}
          onClick={() => setOpen(false)}
          aria-label="Fechar leitura"
        >
          <CloseIcon />
        </button>
        {detail()}
      </aside>
    </div>
  );
};

export default KitTechniquePicker;
