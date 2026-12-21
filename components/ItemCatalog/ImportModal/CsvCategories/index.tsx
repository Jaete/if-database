'use client';

import { useId } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { plural } from '@/lib/plural';
import { norm } from '@/lib/itemColumns';
import {
  SHOPS,
  shopIdOf,
  shopOf,
  type ICategoryView,
  type IShopView,
} from '@/lib/itemCatalog';
import CategoryPicker from '../CategoryPicker';
import Notice from '../Notice';
import Pill from '../Pill';
import ShopSelect from '../ShopSelect';
import type {
  CsvChoice,
  CsvChoices,
  CsvExisting,
  ICsvProblem,
  ICsvValue,
} from '../csvFlow';
import type { CsvColumnChoice } from '../useCsvImport';
import CsvCategoriesHandles from './handles';

interface IProps {
  headers: string[];
  columnChoice: CsvColumnChoice;
  // Índice da coluna em uso (adivinhada ou escolhida) ou `null`.
  columnIndex: number | null;
  columnUnset: boolean;
  onColumn: (choice: CsvColumnChoice) => void;
  rows: number;
  values: ICsvValue[];
  choices: CsvChoices;
  onChoose: (value: string, choice: CsvChoice | undefined) => void;
  pending: ICsvValue[];
  // Vai nascer categoria: a staff escolhe a seção (nunca a reservada).
  needsShop: boolean;
  newShop: string;
  onNewShop: (shop: string) => void;
  categories: ICategoryView[];
  counts: Record<string, number>;
  // Seções completas (fixas + customizadas); ausente = só as fixas.
  shops?: IShopView[];
  // Destino de todas as linhas (sem coluna de categoria).
  categoryKey: string | null;
  onCategory: (key: string) => void;
  // Destino das linhas sem categoria (com coluna).
  blankKey: string | null;
  onBlank: (key: string | null) => void;
  existing: CsvExisting;
  onExisting: (existing: CsvExisting) => void;
  // Itens da planilha que já estão no catálogo (da prévia em segundo plano).
  existCount: number | null;
  problem: ICsvProblem | null;
}

const NONE = '__none';

/** Passo Categorias (vários): para onde vai cada valor da coluna de categoria. */
const CsvCategories = ({
  headers,
  columnChoice,
  columnIndex,
  columnUnset,
  onColumn,
  rows,
  values,
  choices,
  onChoose,
  pending,
  needsShop,
  newShop,
  onNewShop,
  categories,
  counts,
  shops: shopsProp,
  categoryKey,
  onCategory,
  blankKey,
  onBlank,
  existing,
  onExisting,
  existCount,
  problem,
}: IProps) => {
  const handles = useCssHandles(CsvCategoriesHandles);
  const baseId = useId();
  const shops = shopsProp ?? SHOPS;
  const byKey = new Map(categories.map((c) => [c.key, c]));
  const none = columnChoice.kind === 'none';

  const selected = columnUnset
    ? ''
    : none
      ? NONE
      : columnIndex !== null
        ? headers[columnIndex]
        : '';

  const stateCount = (kind: string) =>
    values.filter((v) => v.state.kind === kind).length;
  const matched = stateCount('match');
  const suggested = stateCount('suggestion');
  const asked = stateCount('ambiguous') + stateCount('off-shop');
  const fresh = stateCount('new');

  const where = (key: string) => {
    const c = byKey.get(key);
    return c ? shopOf(shopIdOf(c, shops), shops).label : '';
  };

  const radio = (
    v: ICsvValue,
    id: string,
    checked: boolean,
    choice: CsvChoice,
    label: React.ReactNode,
    sub?: string,
    tag?: string
  ) => (
    <label className={handles.itemCsvChoice} key={id}>
      <input
        type="radio"
        name={`${baseId}-${norm(v.value)}`}
        checked={checked}
        onChange={() => onChoose(v.value, choice)}
      />
      {label}
      {sub && <small>{sub}</small>}
      {tag && <em>{tag}</em>}
    </label>
  );

  const isKey = (value: string, key: string) => {
    const c = choices[norm(value)];
    return c?.kind === 'key' && c.key === key;
  };
  const isCreate = (value: string) => choices[norm(value)]?.kind === 'create';

  const row = (v: ICsvValue) => {
    const st = v.state;
    const name =
      v.value === '' ? (
        <strong className={handles.itemCsvValBlank}>sem categoria</strong>
      ) : (
        <strong>{v.value}</strong>
      );
    let pill: React.ReactNode = null;
    let res: React.ReactNode = null;
    if (st.kind === 'match') {
      pill = <Pill tone="ok">casou</Pill>;
      res = (
        <div className={handles.itemCsvValTo}>
          <b>{byKey.get(st.key)?.name}</b>
          <span>{where(st.key)}</span>
        </div>
      );
    } else if (st.kind === 'suggestion') {
      pill = <Pill tone="acc">sugestão</Pill>;
      const c = byKey.get(st.key);
      res = (
        <>
          <p className={handles.itemCsvValWhy}>Parecido com {c?.name}.</p>
          <div
            className={handles.itemCsvChoices}
            role="radiogroup"
            aria-label={`Categoria de ${v.value}`}
          >
            {radio(
              v,
              'use',
              isKey(v.value, st.key),
              { kind: 'key', key: st.key },
              <>
                Usar <b>{c?.name}</b>
              </>,
              where(st.key),
              'sugerido'
            )}
            {radio(
              v,
              'new',
              isCreate(v.value),
              { kind: 'create' },
              <>Criar “{v.value}”</>
            )}
          </div>
        </>
      );
    } else if (st.kind === 'ambiguous') {
      pill = choices[norm(v.value)] ? (
        <Pill tone="ok">escolhido</Pill>
      ) : (
        <Pill tone="err">escolha</Pill>
      );
      res = (
        <>
          <p className={handles.itemCsvValWhy}>
            Existe em mais de uma categoria.
          </p>
          <div
            className={handles.itemCsvChoices}
            role="radiogroup"
            aria-label={`Categoria de ${v.value}`}
          >
            {st.keys.map((k) =>
              radio(
                v,
                k,
                isKey(v.value, k),
                { kind: 'key', key: k },
                <b>{byKey.get(k)?.name}</b>,
                `${where(k)} · ${counts[k] ?? 0}`
              )
            )}
            {radio(
              v,
              'new',
              isCreate(v.value),
              { kind: 'create' },
              'Criar nova'
            )}
          </div>
        </>
      );
    } else if (st.kind === 'off-shop') {
      pill = choices[norm(v.value)] ? (
        <Pill tone="ok">escolhido</Pill>
      ) : (
        <Pill tone="err">escolha</Pill>
      );
      res = (
        <>
          <p className={handles.itemCsvValWhy}>{st.message}</p>
          <div
            className={handles.itemCsvChoices}
            role="radiogroup"
            aria-label={`Categoria de ${v.value}`}
          >
            {radio(
              v,
              'new',
              isCreate(v.value),
              { kind: 'create' },
              <>Criar “{v.value}”</>
            )}
            {radio(
              v,
              'skip',
              choices[norm(v.value)]?.kind === 'skip',
              { kind: 'skip' },
              'Pular estas linhas'
            )}
          </div>
        </>
      );
    } else if (st.kind === 'new') {
      pill = <Pill tone="info">nova</Pill>;
      res = (
        <div className={handles.itemCsvValTo}>
          <b>{v.value}</b>
          <span>
            categoria nova em{' '}
            {newShop ? shopOf(newShop, shops).label : 'uma seção a escolher'}
          </span>
        </div>
      );
    } else {
      pill = <Pill tone="warn">vazio</Pill>;
      res = (
        <label className={handles.itemCsvField}>
          Estas linhas vão para
          <select
            className={handles.itemCsvSelect}
            value={blankKey ?? ''}
            onChange={(e) => onBlank(e.target.value || null)}
          >
            <option value="">Pular estas linhas</option>
            {shops.map((shop) => {
              const list = categories.filter(
                (c) => shopIdOf(c, shops) === shop.id
              );
              return list.length ? (
                <optgroup key={shop.id} label={shop.label}>
                  {list.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              ) : null;
            })}
          </select>
        </label>
      );
    }
    return (
      <div
        key={norm(v.value) || '__blank'}
        className={handles.itemCsvVal}
        data-need={
          (st.kind === 'ambiguous' || st.kind === 'off-shop') &&
          !choices[norm(v.value)]
            ? ''
            : undefined
        }
      >
        <div className={handles.itemCsvValName}>
          {name}
          <span className={handles.itemCsvValMeta}>
            {plural(v.rows, 'linha', 'linhas')} {pill}
          </span>
        </div>
        <div className={handles.itemCsvValRes}>{res}</div>
      </div>
    );
  };

  return (
    <div className={handles.itemImpPad}>
      <div className={handles.itemCsvColPick}>
        <label className={handles.itemCsvField}>
          Coluna da categoria
          <select
            className={handles.itemCsvSelect}
            value={selected}
            onChange={(e) => {
              const v = e.target.value;
              onColumn(
                v === NONE ? { kind: 'none' } : { kind: 'header', header: v }
              );
            }}
          >
            {columnUnset && (
              <option value="" disabled>
                Escolher coluna
              </option>
            )}
            {headers.map((h, i) => (
              <option key={`${h}-${i}`} value={h}>
                {h}
              </option>
            ))}
            <option value={NONE}>Nenhuma: tudo numa categoria</option>
          </select>
        </label>
      </div>

      {problem && (
        <Notice tone="err" title={problem.title}>
          <p>{problem.text}</p>
        </Notice>
      )}

      {none ? (
        <CategoryPicker
          categories={categories}
          counts={counts}
          value={categoryKey}
          onChange={onCategory}
          label={`Todas as ${rows} linhas vão para`}
        />
      ) : (
        columnIndex !== null && (
          <>
            <div className={handles.itemCsvValsHead}>
              <span>
                {plural(values.length, 'valor', 'valores')} em{' '}
                {plural(rows, 'linha', 'linhas')}
              </span>
              <span className={handles.itemCsvValsPills}>
                {matched > 0 && (
                  <Pill tone="ok">{plural(matched, 'casou', 'casaram')}</Pill>
                )}
                {suggested > 0 && (
                  <Pill tone="acc">
                    {plural(suggested, 'sugestão', 'sugestões')}
                  </Pill>
                )}
                {asked > 0 && (
                  <Pill tone={pending.length ? 'err' : 'ok'}>
                    {pending.length
                      ? `${pending.length} para escolher`
                      : 'escolhas feitas'}
                  </Pill>
                )}
                {fresh > 0 && (
                  <Pill tone="info">{plural(fresh, 'nova', 'novas')}</Pill>
                )}
              </span>
            </div>
            <div className={handles.itemCsvVals}>{values.map(row)}</div>
            {needsShop && (
              <ShopSelect
                shops={shops}
                value={newShop}
                onChange={onNewShop}
                label="Seção das categorias novas"
              />
            )}
          </>
        )
      )}

      {(none ? !!categoryKey : columnIndex !== null) && (
        <div className={handles.itemCsvExist}>
          <b>Itens que já existem</b>
          <span className={handles.itemCsvExistCount}>
            {existCount === null
              ? 'Mesmo nome na mesma categoria.'
              : existCount === 0
                ? 'Nenhum item da planilha está no catálogo.'
                : `${plural(existCount, 'item da planilha já está', 'itens da planilha já estão')} no catálogo (mesmo nome na mesma categoria).`}
          </span>
          <span
            className={handles.itemCsvSeg}
            role="radiogroup"
            aria-label="Itens que já existem"
          >
            {(['update', 'skip'] as const).map((opt) => (
              <button
                key={opt}
                type="button"
                role="radio"
                aria-checked={existing === opt}
                onClick={() => onExisting(opt)}
              >
                {opt === 'update' ? 'Atualizar' : 'Pular'}
              </button>
            ))}
          </span>
        </div>
      )}
    </div>
  );
};

export default CsvCategories;
