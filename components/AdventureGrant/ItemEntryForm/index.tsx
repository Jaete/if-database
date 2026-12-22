'use client';

import type { KeyboardEvent, ReactNode } from 'react';
import type { ILedgerEntryView } from '@/services/adventure.service';
import type { ILedgerInput } from '@/lib/adventureLedger';
import type { IGrantParticipant, SaveResult } from '../useAdventureGrant';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { ITEM_ROWS_MAX } from '@/lib/adventureGrantForm';
import { GIL_GRANT_MAX, LEDGER_MAX } from '@/lib/adventureLedger';
import { formatXp } from '@/lib/xp';
import { useItemEntryForm } from './useItemEntryForm';
import { AlertIcon, CloseIcon, PencilIcon } from '../../Icons';
import AdventureFrameHandles from '../../AdventureFrame/handles';
import AdventurePortrait from '../../AdventurePortrait';
import ItemIcon from '../../ItemIcon';
import ItemSearch from '../../ItemSearch';
import ItemTier from '../../ItemTier';
import GrantReceipt from '../GrantReceipt';
import RecipientPicker from '../RecipientPicker';
import AdventureGrantHandles from '../handles';
import QtyCell from './QtyCell';
import ItemEntryFormHandles from './handles';

interface IProps {
  post: number;
  only: string;
  people: IGrantParticipant[];
  editing: ILedgerEntryView | null;
  editingGone: boolean;
  /** Total entries in the adventure (the cap is per adventure). */
  ledgerCount: number;
  conflict: boolean;
  reloading: boolean;
  onReload: () => void;
  onSave: (
    body: ILedgerInput,
    target: ILedgerEntryView | null
  ) => Promise<SaveResult>;
  onSaved: (entry: ILedgerEntryView, dropped: string[]) => void;
  onCancel: () => void;
  children: ReactNode;
}

const TIERS = ['F', 'E', 'D', 'C', 'B', 'A', 'S'];

const first = (name: string) => name.split(' ')[0];

/** "Dar item": items and gil for each marked person, from the catalog. */
const ItemEntryForm = ({
  post,
  only,
  people,
  editing,
  editingGone,
  ledgerCount,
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
  const handles = useCssHandles(ItemEntryFormHandles);
  const f = useItemEntryForm({
    post,
    only,
    people,
    editing,
    save: onSave,
    onSaved,
  });

  const full = !editing && ledgerCount >= LEDGER_MAX;
  const shownError =
    f.error || (f.attempted && !f.built.ok ? f.built.error : '');
  const banner = (
    tone: 'info' | 'warn' | '',
    body: ReactNode,
    alert = false
  ) => (
    <div
      className={`${shared.adventureGrantBanner}${
        tone ? ` ${applyModifiers(shared.adventureGrantBanner, tone)}` : ''
      }`}
      role={alert ? 'alert' : 'status'}
    >
      {tone === 'info' ? <PencilIcon /> : <AlertIcon />}
      <div>{body}</div>
    </div>
  );

  const onSearchKey = (event: KeyboardEvent<HTMLInputElement>) => {
    const list = f.found.list;
    if (event.key === 'Escape' && f.open) {
      // Closes the list only; the modal keeps its Esc for the next press.
      event.preventDefault();
      f.setOpen(false);
    } else if (event.key === 'ArrowDown' && list.length) {
      event.preventDefault();
      f.setOpen(true);
      f.setHi(Math.min(list.length - 1, f.hi + 1));
    } else if (event.key === 'ArrowUp' && list.length) {
      event.preventDefault();
      f.setHi(Math.max(0, f.hi - 1));
    } else if (event.key === 'Enter' && f.open && list[f.hi]) {
      event.preventDefault();
      f.addItem(list[f.hi]);
    }
  };

  const rowMeta = (itemId: string) => {
    const item = f.itemsById.get(itemId);
    return {
      item,
      sub: item
        ? [
            f.categoryName(item.categoryKey),
            item.price ? `${formatXp(item.price)} gil` : '',
          ]
            .filter(Boolean)
            .join(' · ')
        : '',
    };
  };

  const itemLabel = (itemId: string, name: string) => {
    const { item, sub } = rowMeta(itemId);
    return (
      <span className={handles.adventureGrantMtxItem}>
        <ItemTier tier={item?.tier ?? null} />
        <ItemIcon
          icon={item?.icon ?? null}
          fallback={item ? f.bannerOf(item.categoryId) : null}
          size="sm"
        />
        <span>
          <b>{name}</b>
          {sub && <span>{sub}</span>}
        </span>
      </span>
    );
  };

  const personCount = (id: string) =>
    f.loot(id).items.reduce((sum, i) => sum + i.qty, 0);

  const gilInput = (p: IGrantParticipant) => {
    const err = f.built.ok ? '' : (f.built.rowErrors[p.id] ?? '');
    return (
      <>
        <span
          className={`${frame.adventureFrameNum}${
            err ? ` ${applyModifiers(frame.adventureFrameNum, 'bad')}` : ''
          }`}
          data-unit="gil"
        >
          <input
            className={frame.adventureFrameNumInput}
            inputMode="numeric"
            aria-label={`Gil para ${first(p.name)}`}
            aria-invalid={!!err}
            value={f.gil[p.id] ?? ''}
            placeholder="0"
            onChange={(e) => f.setGil(p.id, e.target.value)}
          />
        </span>
        {err && (
          <span className={frame.adventureFrameFieldError} role="alert">
            {err}
          </span>
        )}
      </>
    );
  };

  const many = f.marked.length > 1;
  const finder = (
    <div
      className={handles.adventureGrantFinder}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) f.setOpen(false);
      }}
    >
      <div className={handles.adventureGrantFinderRow}>
        <ItemSearch
          label="Buscar item no catálogo"
          placeholder={
            f.atLimit
              ? 'Limite de itens atingido'
              : 'Buscar no catálogo e adicionar…'
          }
          value={f.query}
          disabled={f.atLimit || !f.catalog}
          expanded={f.open && f.hasCriteria}
          onChange={f.setQuery}
          onFocus={() => f.setOpen(true)}
          onKeyDown={onSearchKey}
        />
        <select
          className={handles.adventureGrantSelect}
          aria-label="Categoria"
          value={f.categoryKey}
          disabled={f.atLimit || !f.catalog}
          onChange={(e) => f.setCategoryKey(e.target.value)}
        >
          <option value="">Todas as categorias</option>
          {f.categories.map((c) => (
            <option key={c.key} value={c.key}>
              {c.name}
            </option>
          ))}
        </select>
        <span
          className={handles.adventureGrantTiers}
          role="group"
          aria-label="Tier"
        >
          {TIERS.map((t) => (
            <button
              key={t}
              type="button"
              className={handles.adventureGrantTierBtn}
              aria-pressed={f.tiers.includes(t)}
              disabled={f.atLimit || !f.catalog}
              onClick={() => f.toggleTier(t)}
            >
              {t}
            </button>
          ))}
        </span>
      </div>
      {f.open && f.hasCriteria && (
        <div
          className={handles.adventureGrantPop}
          role="listbox"
          aria-label="Itens do catálogo"
          // Keeps the focus in the search box while an option is clicked.
          onMouseDown={(e) => e.preventDefault()}
        >
          {f.found.list.map((item, i) => {
            const there = f.taken(item._id);
            return (
              <div
                key={item._id}
                role="option"
                aria-selected={i === f.hi}
                aria-disabled={there}
                className={`${handles.adventureGrantPopRow}${
                  i === f.hi
                    ? ` ${applyModifiers(handles.adventureGrantPopRow, 'hi')}`
                    : ''
                }`}
                onMouseEnter={() => f.setHi(i)}
              >
                <ItemTier tier={item.tier} />
                <ItemIcon
                  icon={item.icon}
                  fallback={f.bannerOf(item.categoryId)}
                  size="sm"
                />
                <span className={handles.adventureGrantPopName}>
                  <b>{item.name}</b>
                  <span>{f.categoryName(item.categoryKey)}</span>
                </span>
                <span className={handles.adventureGrantMono}>
                  {item.price ? `${formatXp(item.price)} gil` : ''}
                </span>
                {there ? (
                  <span className={frame.adventureFrameNote}>já na lista</span>
                ) : (
                  <button
                    type="button"
                    className={shared.adventureGrantLink}
                    onClick={() => f.addItem(item)}
                  >
                    Adicionar
                  </button>
                )}
              </div>
            );
          })}
          <div className={handles.adventureGrantPopFoot}>
            {f.found.total === 0
              ? 'Nada encontrado. Serviços não aparecem.'
              : `${f.found.total} ${f.found.total === 1 ? 'resultado' : 'resultados'} · ↑↓ escolhe, Enter adiciona com 1 para cada marcado · serviços não aparecem`}
          </div>
        </div>
      )}
    </div>
  );

  const total =
    f.itemTotal > 0
      ? `${f.itemTotal} ${f.itemTotal === 1 ? 'item' : 'itens'}`
      : f.gilTotal > 0
        ? `${formatXp(f.gilTotal)} gil`
        : '0 itens';

  return (
    <div className={frame.adventureFrameBody}>
      <div className={frame.adventureFrameMain}>
        {editing &&
          banner(
            'info',
            <>
              <b>
                Editando o lançamento
                {editing.reason ? ` “${editing.reason}”` : ''}.
              </b>{' '}
              Ele ainda está em aberto, então muda sem tocar nas fichas. A
              versão anterior fica no histórico da aventura.
            </>
          )}
        {editingGone &&
          banner(
            'warn',
            <>
              <b>O lançamento que você editava não está mais em aberto.</b> O
              que você preencheu será registrado como um lançamento novo.
            </>
          )}
        {full &&
          banner(
            '',
            <>
              <b>Esta aventura chegou a {LEDGER_MAX} lançamentos.</b> Apague ou
              junte lançamentos em aberto, ou finalize a aventura.
            </>,
            true
          )}
        <RecipientPicker
          idPrefix="adventure-grant-item-who"
          people={people}
          selected={f.selected}
          title="Quem recebe"
          caption={`${f.marked.length} de ${people.length} · cada marcado vira uma coluna`}
          variant="chips"
          onToggle={f.toggle}
          onAll={f.selectAll}
          onNone={f.selectNone}
        />
        <section>
          <h2>
            O que cada um recebe
            <small>
              {f.rows.length} de {ITEM_ROWS_MAX} itens · só do catálogo, sem
              serviços
            </small>
          </h2>
          {finder}
          {f.catalogFailed && (
            <p className={frame.adventureFrameError} role="alert">
              Não foi possível carregar o catálogo. Recarregue a tela.
            </p>
          )}
          {f.atLimit &&
            banner(
              'warn',
              <>
                <b>
                  {ITEM_ROWS_MAX} de {ITEM_ROWS_MAX} itens neste lançamento.
                </b>{' '}
                Registre este e abra outro para o resto. Quantidade vai de 1 a
                999 por célula.
              </>
            )}
          <p className={frame.adventureFrameNote}>
            O item entra com <b>1 para cada marcado</b>. Zere quem não recebe;
            “Copiar para todos” repete na linha toda a quantidade do primeiro
            marcado que a tem.
          </p>

          {f.marked.length === 0 ? (
            <p className={frame.adventureFrameNote}>
              Marque ao menos um personagem para montar a lista.
            </p>
          ) : (
            <>
              <div className={handles.adventureGrantTable}>
                <table className={handles.adventureGrantMtx}>
                  <thead>
                    <tr>
                      <th scope="col">Item</th>
                      {f.marked.map((p) => (
                        <th key={p.id} scope="col">
                          <span className={handles.adventureGrantMtxWho}>
                            <AdventurePortrait
                              name={p.name}
                              image={p.image}
                              size="sm"
                            />
                            {first(p.name)}
                            <small>
                              {personCount(p.id)}{' '}
                              {personCount(p.id) === 1 ? 'item' : 'itens'}
                            </small>
                          </span>
                        </th>
                      ))}
                      <th scope="col">
                        <span className={frame.adventureFrameNote}>Ações</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {f.rows.length === 0 ? (
                      <tr>
                        <td colSpan={f.marked.length + 2}>
                          <span className={frame.adventureFrameNote}>
                            Nenhum item. O lançamento pode ser só de gil.
                          </span>
                        </td>
                      </tr>
                    ) : (
                      f.rows.map((row) => (
                        <tr key={row.itemId}>
                          <th scope="row">{itemLabel(row.itemId, row.name)}</th>
                          {f.marked.map((p) => (
                            <td key={p.id}>
                              <QtyCell
                                value={row.qty[p.id] ?? 0}
                                label={`${first(p.name)} (${row.name})`}
                                onChange={(n) => f.setQty(row.itemId, p.id, n)}
                              />
                            </td>
                          ))}
                          <td>
                            <span className={handles.adventureGrantMtxActs}>
                              {many && (
                                <button
                                  type="button"
                                  className={shared.adventureGrantLink}
                                  onClick={() => f.copyQty(row.itemId)}
                                >
                                  Copiar para todos
                                </button>
                              )}
                              <button
                                type="button"
                                className={`${shared.adventureGrantLink} ${applyModifiers(shared.adventureGrantLink, 'danger')}`}
                                onClick={() => f.removeRow(row.itemId)}
                              >
                                Remover
                              </button>
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot>
                    <tr className={handles.adventureGrantMtxGil}>
                      <th scope="row">
                        <span className={handles.adventureGrantMtxItem}>
                          <span>
                            <b>Gil</b>
                            <span>
                              opcional · até {formatXp(GIL_GRANT_MAX)} por
                              pessoa
                            </span>
                          </span>
                        </span>
                      </th>
                      {f.marked.map((p) => (
                        <td key={p.id}>{gilInput(p)}</td>
                      ))}
                      <td>
                        <span className={handles.adventureGrantMtxActs}>
                          {many && (
                            <button
                              type="button"
                              className={shared.adventureGrantLink}
                              onClick={f.copyGil}
                            >
                              Copiar para todos
                            </button>
                          )}
                        </span>
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <div className={handles.adventureGrantBlocks}>
                {f.marked.map((p) => (
                  <div key={p.id} className={handles.adventureGrantBlock}>
                    <div className={handles.adventureGrantBlockHead}>
                      <AdventurePortrait
                        name={p.name}
                        image={p.image}
                        size="sm"
                      />
                      <div>
                        <b>{p.name}</b>
                        <span>
                          {personCount(p.id)}{' '}
                          {personCount(p.id) === 1 ? 'item' : 'itens'}
                        </span>
                      </div>
                    </div>
                    {f.rows.map((row) => (
                      <div
                        key={row.itemId}
                        className={handles.adventureGrantBlockLine}
                      >
                        {itemLabel(row.itemId, row.name)}
                        <QtyCell
                          value={row.qty[p.id] ?? 0}
                          label={`${first(p.name)} (${row.name})`}
                          onChange={(n) => f.setQty(row.itemId, p.id, n)}
                        />
                        <span className={handles.adventureGrantBlockActs}>
                          {many && (
                            <button
                              type="button"
                              className={shared.adventureGrantLink}
                              onClick={() => f.copyQty(row.itemId)}
                            >
                              Copiar para todos
                            </button>
                          )}
                          <button
                            type="button"
                            className={`${shared.adventureGrantLink} ${applyModifiers(shared.adventureGrantLink, 'danger')}`}
                            aria-label={`Remover ${row.name} da lista, para todos`}
                            onClick={() => f.removeRow(row.itemId)}
                          >
                            <CloseIcon width={12} height={12} /> Remover
                          </button>
                        </span>
                      </div>
                    ))}
                    <div className={handles.adventureGrantBlockLine}>
                      <span className={handles.adventureGrantGilLabel}>
                        Gil
                      </span>
                      {gilInput(p)}
                      {many && (
                        <span className={handles.adventureGrantBlockActs}>
                          <button
                            type="button"
                            className={shared.adventureGrantLink}
                            onClick={f.copyGil}
                          >
                            Copiar para todos
                          </button>
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
        {children}
      </div>
      <GrantReceipt
        reason={f.reason}
        reasonRequired={false}
        reasonInvalid={false}
        reasonNote="Aparece no cartão do post e no diário de cada ficha."
        onReason={f.setReason}
        total={
          <div className={frame.adventureFrameTotal}>
            <span>No lançamento</span>
            <div>
              <b>{total}</b>
              <small>
                {f.rows.length} {f.rows.length === 1 ? 'tipo' : 'tipos'} ·{' '}
                {formatXp(f.gilTotal)} gil somando {f.marked.length}
              </small>
            </div>
          </div>
        }
        summary={
          <>
            <span>
              <b>{f.marked.length - f.droppedIds.length}</b> de {people.length}{' '}
              recebem
            </span>
            {f.droppedIds.length > 0 && (
              <span>
                {f.droppedIds
                  .map((id) =>
                    first(people.find((p) => p.id === id)?.name ?? '')
                  )
                  .join(', ')}{' '}
                não {f.droppedIds.length === 1 ? 'recebe' : 'recebem'} nada e{' '}
                {f.droppedIds.length === 1 ? 'ficará' : 'ficarão'} de fora.
              </span>
            )}
            <span>
              Fica <b>em aberto</b>: o inventário só muda ao finalizar.
            </span>
          </>
        }
        submitLabel={editing ? 'Salvar alterações' : 'Registrar itens'}
        cancelLabel={editing ? 'Cancelar edição' : 'Cancelar'}
        hint={
          editing
            ? 'A versão anterior fica no histórico da aventura.'
            : `Fica no post #${post} e no recibo da finalização.`
        }
        hintError={f.attempted && !f.built.ok}
        saving={f.saving}
        blocked={full}
        error={shownError}
        conflict={conflict}
        reloading={reloading}
        onReload={onReload}
        onSubmit={() => void f.submit()}
        onCancel={onCancel}
      >
        <div className={handles.adventureGrantPkList}>
          {f.marked.length === 0 && (
            <p className={frame.adventureFrameNote}>Ninguém marcado.</p>
          )}
          {f.marked.map((p) => {
            const l = f.loot(p.id);
            return (
              <div key={p.id} className={handles.adventureGrantPkLi}>
                <AdventurePortrait name={p.name} image={p.image} size="sm" />
                <div>
                  <b>{p.name}</b>
                  <span>
                    {l.items.length
                      ? l.items.map((i) => `${i.qty}× ${i.name}`).join(', ')
                      : 'sem itens'}
                  </span>
                </div>
                <span className={handles.adventureGrantMono}>
                  {l.gil ? `${formatXp(l.gil)} gil` : ''}
                </span>
              </div>
            );
          })}
        </div>
      </GrantReceipt>
    </div>
  );
};

export default ItemEntryForm;
