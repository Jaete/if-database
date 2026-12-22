'use client';

import type { ReactNode } from 'react';
import type { ILedgerEntryView } from '@/services/adventure.service';
import type { ILedgerInput } from '@/lib/adventureLedger';
import type { IGrantParticipant, SaveResult } from '../useAdventureGrant';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { rangeLabel, xpBreakdown } from '@/lib/adventureGrantForm';
import { receiptValue } from '@/lib/adventureFinish';
import { XP_CATEGORIES, formatXp } from '@/lib/xp';
import { useXpEntryForm } from './useXpEntryForm';
import { AlertIcon, PencilIcon } from '../../Icons';
import XpLines from '../../XpLines';
import XpSources from '../../XpSources';
import AdventureFrameHandles from '../../AdventureFrame/handles';
import GrantReceipt from '../GrantReceipt';
import RecipientPicker from '../RecipientPicker';
import AdventureGrantHandles from '../handles';
import XpEntryFormHandles from './handles';

interface IProps {
  post: number;
  only: string;
  people: IGrantParticipant[];
  /** The open entry being edited, if any. */
  editing: ILedgerEntryView | null;
  /** The entry being edited vanished (deleted or consolidated elsewhere). */
  editingGone: boolean;
  conflict: boolean;
  reloading: boolean;
  onReload: () => void;
  onSave: (
    body: ILedgerInput,
    target: ILedgerEntryView | null
  ) => Promise<SaveResult>;
  onSaved: (entry: ILedgerEntryView) => void;
  onCancel: () => void;
  /** The ledger sections, after the form. */
  children: ReactNode;
}

// The group has no correction (negative XP goes through the sheet).
const CATEGORIES = XP_CATEGORIES.filter(([key]) => key !== 'correcao');

/** "Dar XP": a table source for all marked people, or one value each. */
const XpEntryForm = ({
  post,
  only,
  people,
  editing,
  editingGone,
  conflict,
  reloading,
  onReload,
  onSave,
  onSaved,
  onCancel,
  children,
}: IProps) => {
  const frame = useCssHandles(AdventureFrameHandles);
  const shared = useCssHandles(AdventureGrantHandles);
  const handles = useCssHandles(XpEntryFormHandles);
  const f = useXpEntryForm({
    post,
    only,
    people,
    editing,
    save: onSave,
    onSaved,
  });
  const source = f.mode === 'source';
  const targets = people.map((p) => ({
    id: p.id,
    name: p.name,
    level: p.level,
    xp: 0,
  }));

  const perPerson = f.marked.map((p) => f.values[p.id] ?? 0);
  const min = perPerson.length ? Math.min(...perPerson) : 0;
  const max = perPerson.length ? Math.max(...perPerson) : 0;
  const shownError =
    f.error || (f.attempted && !f.built.ok ? f.built.error : '');

  const mode = (key: 'source' | 'free', title: string, text: string) => (
    <button
      type="button"
      className={handles.adventureGrantSegBtn}
      aria-pressed={f.mode === key}
      onClick={() => f.setMode(key)}
    >
      <b>{title}</b>
      <span>{text}</span>
    </button>
  );

  const value = (p: IGrantParticipant, on: boolean) => {
    if (!on) {
      return (
        <span
          className={`${handles.adventureGrantGain} ${applyModifiers(handles.adventureGrantGain, 'zero')}`}
        >
          não recebe
        </span>
      );
    }
    const err = f.errors[p.id];
    if (source && f.lines.length === 0) {
      return (
        <span
          className={`${handles.adventureGrantGain} ${applyModifiers(handles.adventureGrantGain, 'zero')}`}
        >
          aguardando fonte
        </span>
      );
    }
    if (source) {
      return err ? (
        <span className={frame.adventureFrameFieldError} role="alert">
          <AlertIcon />
          {err}
        </span>
      ) : (
        <>
          <span className={handles.adventureGrantGain}>
            +{formatXp(f.values[p.id] ?? 0)} XP
          </span>
          <span className={handles.adventureGrantGainNote}>
            {xpBreakdown(f.lines, p.level)}
          </span>
        </>
      );
    }
    const before = editing?.recipients.find((r) => r.playerId === p.id)?.xp;
    const text = f.free[p.id] ?? '';
    const showErr = !!err && (f.attempted || text !== '');
    const inputId = `adventure-grant-xp-${p.id}`;
    return (
      <>
        <span
          className={`${frame.adventureFrameNum}${
            showErr ? ` ${applyModifiers(frame.adventureFrameNum, 'bad')}` : ''
          }`}
          data-unit="XP"
        >
          <input
            id={inputId}
            className={frame.adventureFrameNumInput}
            inputMode="numeric"
            aria-label={`XP de ${p.name}`}
            aria-invalid={showErr}
            value={text}
            onChange={(e) => f.setFree(p.id, e.target.value)}
          />
        </span>
        {showErr ? (
          <span className={frame.adventureFrameFieldError} role="alert">
            <AlertIcon />
            {err}
          </span>
        ) : (
          editing && (
            <span className={handles.adventureGrantGainNote}>
              {before === undefined
                ? 'novo neste lançamento'
                : before === f.values[p.id]
                  ? 'sem mudança'
                  : `era ${formatXp(before)}`}
            </span>
          )
        )}
      </>
    );
  };

  const hint = editing
    ? 'A versão anterior fica no histórico da aventura.'
    : `Fica no post #${post} e no recibo da finalização.`;

  return (
    <div className={frame.adventureFrameBody}>
      <div className={frame.adventureFrameMain}>
        {editing && (
          <div
            className={`${shared.adventureGrantBanner} ${applyModifiers(shared.adventureGrantBanner, 'info')}`}
            role="status"
          >
            <PencilIcon />
            <div>
              <b>
                Editando o lançamento
                {editing.reason ? ` “${editing.reason}”` : ''}.
              </b>{' '}
              Ele ainda está em aberto, então muda sem tocar nas fichas. A
              versão anterior fica no histórico da aventura.
            </div>
          </div>
        )}
        {editingGone && (
          <div
            className={`${shared.adventureGrantBanner} ${applyModifiers(shared.adventureGrantBanner, 'warn')}`}
            role="status"
          >
            <AlertIcon />
            <div>
              <b>O lançamento que você editava não está mais em aberto.</b> O
              que você preencheu será registrado como um lançamento novo.
            </div>
          </div>
        )}
        <div
          className={handles.adventureGrantSeg}
          role="group"
          aria-label="Como dar a XP"
        >
          {mode(
            'source',
            'Fonte da tabela',
            'Missão, criaturas, exploração… o mesmo valor para cada um, sem dividir'
          )}
          {mode('free', 'XP livre', 'Um valor digitado para cada personagem')}
        </div>
        <RecipientPicker
          idPrefix="adventure-grant-xp-who"
          people={people}
          selected={f.selected}
          title="Quem recebe"
          caption={`${f.marked.length} de ${people.length} ${
            people.length === 1 ? 'marcado' : 'marcados'
          } · ${source ? 'prévia por pessoa' : 'cada um com o seu valor'}`}
          variant="rows"
          onToggle={f.toggle}
          onAll={f.selectAll}
          onNone={f.selectNone}
          renderValue={value}
        />
        {source ? (
          <section>
            <h2>
              De onde vem
              <small>toque para somar; dá para juntar várias</small>
            </h2>
            <XpSources
              targets={targets}
              categories={CATEGORIES}
              initialCategory="missoes"
              raidParticipants={people.length}
              onAdd={f.addLine}
            />
            <p className={frame.adventureFrameNote}>
              O XP de criatura fica congelado pelo nível de cada um no momento
              do registro.
            </p>
          </section>
        ) : (
          <p className={frame.adventureFrameNote}>
            Sem dividir e sem fórmula: o que você digita é o que cada um recebe
            ao finalizar. Só inteiros positivos; correção negativa continua pela
            ficha.
          </p>
        )}
        {children}
      </div>
      <GrantReceipt
        reason={f.reason}
        reasonRequired
        reasonInvalid={f.reasonInvalid}
        reasonNote={
          source
            ? 'Preenchido pela fonte; reescreva à vontade. Aparece no cartão do post e no diário de cada ficha.'
            : 'No XP livre não há fonte para preencher: escreva o porquê.'
        }
        onReason={f.setReason}
        total={
          <div className={frame.adventureFrameTotal}>
            <span>{source ? 'Por pessoa' : 'Total'}</span>
            <div>
              <b>{source ? rangeLabel(min, max) : `${formatXp(f.total)} XP`}</b>
              <small>
                {source
                  ? `${formatXp(f.total)} XP somando ${f.marked.length}`
                  : `${f.marked.length} ${f.marked.length === 1 ? 'pessoa' : 'pessoas'}`}
              </small>
            </div>
          </div>
        }
        summary={
          <>
            <span>
              <b>{f.marked.length}</b> de {people.length} recebem
            </span>
            {f.change && (
              <span>
                <b>Mudou:</b> {f.change}.
              </span>
            )}
            <span>
              Fica <b>em aberto</b> até a finalização: a ficha não muda agora.
            </span>
          </>
        }
        submitLabel={editing ? 'Salvar alterações' : 'Registrar XP'}
        cancelLabel={editing ? 'Cancelar edição' : 'Cancelar'}
        hint={hint}
        hintError={f.attempted && !f.built.ok}
        saving={f.saving}
        blocked={false}
        error={shownError}
        conflict={conflict}
        reloading={reloading}
        onReload={onReload}
        onSubmit={() => void f.submit()}
        onCancel={onCancel}
      >
        {source ? (
          <XpLines
            items={f.lines.map((l) => {
              const vals = f.marked.map((p) => receiptValue([l], p.level));
              const lo = vals.length ? Math.min(...vals) : 0;
              const hi = vals.length ? Math.max(...vals) : 0;
              return {
                label: l.line,
                amount: `+${rangeLabel(lo, hi)}`,
                note: l.creature ? 'varia com o nível de cada um' : undefined,
              };
            })}
            emptyText="Nenhuma fonte ainda. Toque numa fonte para somar."
            onRemove={f.removeLine}
          />
        ) : (
          <dl className={handles.adventureGrantKv}>
            {f.marked.map((p) => (
              <div key={p.id}>
                <dt>{p.name}</dt>
                <dd>{f.values[p.id] ? `+${formatXp(f.values[p.id])}` : '—'}</dd>
              </div>
            ))}
          </dl>
        )}
      </GrantReceipt>
    </div>
  );
};

export default XpEntryForm;
