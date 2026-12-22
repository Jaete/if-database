'use client';

import { useEffect, useRef, useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { XP_CATEGORIES, formatXp, xpProgress, xpToNext } from '@/lib/xp';
import { sheetSounds } from '@/lib/sheetSounds';
import { ArrowLeftIcon } from '../../Icons';
import XpFreeValue from '../../XpFreeValue';
import XpLines from '../../XpLines';
import XpSegs from '../../XpSegs';
import XpSources from '../../XpSources';
import type { IXpSourceLine } from '../../XpSources';
import LevelUpButton from '@/components/LevelUpButton';
import { useLevelUp } from '../LevelUpContext';
import GrantXpLayerHandles from './handles';
import '@/styles/components/levelUp.scss';
import '@/styles/components/xpReceipt.scss';

interface ILine {
  line: string;
  value: number;
  /** Written reason of a free value; set only on those lines. */
  free?: string;
}

const signed = (n: number) => `${n < 0 ? '−' : '+'}${formatXp(Math.abs(n))}`;

/**
 * "Conceder XP": o recibo do admin. Fontes rápidas das tabelas do fórum, valor
 * livre (negativo corrige), motivo obrigatório, prévia da barra e uma segunda
 * tela de confirmação. Cobre a ficha inteira, como a camada do códice.
 */
const GrantXpLayer = () => {
  const handles = useCssHandles(GrantXpLayerHandles);
  const { player, progress, grantPrefill, grant, close, busy, error } =
    useLevelUp();
  const name = String(player.name);

  const [lines, setLines] = useState<ILine[]>(
    grantPrefill?.lines?.map((l) => ({ line: l.line, value: l.value })) ?? []
  );
  const [reason, setReason] = useState(grantPrefill?.reason ?? '');
  const [touched, setTouched] = useState(!!grantPrefill?.reason);
  const [confirming, setConfirming] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const total = lines.reduce((sum, l) => sum + l.value, 0);
  const autoReason = lines.map((l) => l.free ?? l.line).join(' + ');
  const finalReason = touched ? reason : autoReason;
  const canConfirm = total !== 0 && finalReason.trim().length > 0;

  const level = progress.level;
  const after = xpProgress(level, progress.pool + total);
  const ups = after.earned - progress.earned;

  useEffect(() => {
    rootRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      if (confirming) setConfirming(false);
      else close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [confirming, close]);

  const add = (line: string, value: number, free?: string) =>
    setLines((prev) => [...prev, { line, value, ...(free ? { free } : {}) }]);

  const target = {
    id: 'player',
    name,
    level,
    xp: progress.pool,
  };

  if (confirming) {
    const next = xpProgress(level, progress.pool + total);
    return (
      <div
        ref={rootRef}
        tabIndex={-1}
        className={handles.luLayer}
        role="dialog"
        aria-modal="true"
        aria-label="Confirmar concessão"
      >
        <div className={handles.luLayerBar}>
          <button
            type="button"
            className={handles.luLayerBack}
            onClick={() => setConfirming(false)}
          >
            <ArrowLeftIcon width={16} height={16} />
            <span>Voltar ao recibo</span>
          </button>
          <span className={handles.luLayerFor}>
            <b>Conceder experiência</b>
            <span>para {name}</span>
          </span>
        </div>
        <div className={handles.luLayerBody}>
          <div className={handles.luGrantConfirm}>
            <h2>
              {total < 0
                ? `Corrigir ${formatXp(total)} XP de ${name}?`
                : `Conceder ${formatXp(total)} XP a ${name}?`}
            </h2>
            <dl>
              <dt>Motivo</dt>
              <dd>{finalReason}</dd>
              <dt>Fontes</dt>
              <dd>
                {lines.map((l) => `${l.line} (${signed(l.value)})`).join(', ')}
              </dd>
              <dt>Experiência</dt>
              <dd>
                {formatXp(progress.into)} →{' '}
                <span
                  className={
                    next.into < 0 ? `${handles.luGrantUpLine}--neg` : undefined
                  }
                >
                  {formatXp(next.into)}
                </span>{' '}
                / {formatXp(xpToNext(next.earned) ?? 0)}
              </dd>
              <dt>Nível</dt>
              <dd>
                {next.into < 0 ? (
                  <>
                    Continua no nível {next.earned}. A XP fica negativa e as
                    próximas concessões compensam. O nível nunca cai.
                  </>
                ) : ups > 0 ? (
                  <b>
                    Alcança o nível {next.earned} ({ups}{' '}
                    {ups === 1 ? 'nível' : 'níveis'}). A ficha libera a subida
                    para o dono.
                  </b>
                ) : (
                  <>Continua no nível {next.earned}.</>
                )}
              </dd>
            </dl>
            {error && (
              <p className={handles.luGrantError} role="alert">
                {error}
              </p>
            )}
            <div>
              <LevelUpButton onClick={() => setConfirming(false)}>
                Revisar
              </LevelUpButton>
              <LevelUpButton
                variant="primary"
                size="lg"
                disabled={busy}
                onClick={() =>
                  void grant({
                    amount: total,
                    reason: finalReason.trim(),
                    lines: lines.map((l) => ({ line: l.line, value: l.value })),
                    freeValues: lines.flatMap((l) =>
                      l.free ? [{ xp: l.value, reason: l.free }] : []
                    ),
                    reversalOf: grantPrefill?.reversalOf,
                  })
                }
              >
                Confirmar concessão
              </LevelUpButton>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const needNow = xpToNext(progress.earned);
  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      className={handles.luLayer}
      role="dialog"
      aria-modal="true"
      aria-label="Conceder experiência"
    >
      <div className={handles.luLayerBar}>
        <button type="button" className={handles.luLayerBack} onClick={close}>
          <ArrowLeftIcon width={16} height={16} />
          <span>Voltar à ficha</span>
        </button>
        <span className={handles.luLayerFor}>
          <b>Conceder experiência</b>
          <span>
            para {name} · {String(player.class ?? '')} {level}
            {progress.pending > 0 ? ` · já alcançou o ${progress.earned}` : ''}
          </span>
        </span>
        <span className={handles.luLayerEsc}>Esc volta à ficha</span>
      </div>
      <div className={handles.luLayerBody}>
        <div className={handles.luGrant}>
          <div className={handles.luGrantSource}>
            <h2>De onde vem a experiência</h2>
            <p>
              Toque numa fonte para somar ao recibo. Dá para juntar várias, por
              exemplo uma missão e o chefe que caiu nela.
            </p>
            <XpSources
              targets={[target]}
              categories={XP_CATEGORIES}
              initialCategory={
                grantPrefill?.reversalOf ? 'correcao' : 'missoes'
              }
              withTournament
              onAdd={(l: IXpSourceLine) => add(l.line, l.value)}
              onSound={(sound) => sheetSounds.play(sound)}
            />
          </div>
          <aside className={handles.luGrantReceipt} aria-label="Recibo">
            <div className={handles.luGrantReceiptIn}>
              <h3>Recibo</h3>
              <XpLines
                items={lines.map((l) => ({
                  label: l.line,
                  amount: signed(l.value),
                  negative: l.value < 0,
                }))}
                emptyText="Nenhuma fonte ainda."
                onRemove={(i) => {
                  setLines((prev) => prev.filter((_, at) => at !== i));
                  sheetSounds.play('crumple');
                }}
              />
              <XpFreeValue
                onAdd={(v, why) => {
                  add(`${v < 0 ? 'Correção' : 'Valor livre'}: ${why}`, v, why);
                  sheetSounds.play('coinsUi');
                }}
              />
              <div className={handles.luGrantTotal}>
                <span>Total</span>
                <b>{signed(total)}</b>
              </div>
              <label className={handles.luGrantLabel}>
                <span>Motivo · aparece no diário</span>
                <input
                  className={handles.luGrantField}
                  type="text"
                  placeholder="Ex.: Missão rank B — A Torre"
                  value={finalReason}
                  maxLength={300}
                  onChange={(e) => {
                    setTouched(true);
                    setReason(e.target.value);
                  }}
                />
              </label>
              <div className={handles.luGrantPreview} aria-live="polite">
                <div className={handles.luGrantPreviewTop}>
                  <span>Barra de XP</span>
                  <b>
                    {formatXp(progress.into)} → {formatXp(after.into)} /{' '}
                    {formatXp(xpToNext(after.earned) ?? 0)}
                  </b>
                </div>
                <XpSegs
                  level={level}
                  pool={progress.pool}
                  total={total}
                  labels
                />
                <div
                  className={`${handles.luGrantUpLine}${
                    after.into < 0
                      ? ` ${handles.luGrantUpLine}--neg`
                      : ups
                        ? ''
                        : ` ${handles.luGrantUpLine}--none`
                  }`}
                >
                  {after.into < 0
                    ? `A XP fica em ${formatXp(after.into)}. O nível ${progress.earned} não cai; as próximas concessões compensam.`
                    : needNow === null &&
                        after.earned >= progress.earned &&
                        ups === 0
                      ? 'Teto atual. A XP continua acumulando para níveis futuros.'
                      : ups
                        ? `→ sobe para o nível ${after.earned} (${ups} ${ups === 1 ? 'nível' : 'níveis'})`
                        : `Faltam ${formatXp((needNow ?? 0) - progress.into - total)} para o nível ${progress.earned + 1}.`}
                </div>
              </div>
            </div>
            <div className={handles.luGrantFoot}>
              <LevelUpButton
                variant="primary"
                size="lg"
                disabled={!canConfirm}
                onClick={() => {
                  sheetSounds.play('paperSlide');
                  setConfirming(true);
                }}
              >
                {total < 0
                  ? `Corrigir ${formatXp(total)} XP`
                  : `Conceder ${total ? `${formatXp(total)} XP` : 'XP'}`}
              </LevelUpButton>
              <small>
                {!total
                  ? 'Some ao menos uma fonte.'
                  : !finalReason.trim()
                    ? 'Escreva o motivo.'
                    : 'Você confirma na próxima tela.'}
              </small>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};

export default GrantXpLayer;
