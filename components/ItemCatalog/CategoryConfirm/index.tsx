'use client';

import { useId, useState } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { plural } from '@/lib/plural';
import { COLUMN_TYPE_LABELS } from '@/lib/itemColumnLabels';
import type { ColumnType, IImpactExample } from '@/lib/itemColumns';
import {
  AlertIcon,
  ChevronRightIcon,
  EyeOffIcon,
  TrashIcon,
} from '../../Icons';
import ItemButton from '../../ItemButton';
import ItemField from '../../ItemField';
import Modal from '../../Modal';
import ItemCategoryConfirmHandles from './handles';
import '@/styles/components/itemCategoryConfirm.scss';

export type CategoryDialog =
  | {
      kind: 'remove';
      id: string;
      label: string;
      count: number;
      // "Nome do item: valor", até três.
      examples: string[];
    }
  | {
      kind: 'type';
      id: string;
      label: string;
      from: ColumnType;
      to: ColumnType;
      converted: number;
      lost: number;
      empty: number;
      examples: IImpactExample[];
    }
  // O servidor achou perda que a tela não previu (dado novo desde que abriu).
  | { kind: 'saveLoss'; message: string }
  | { kind: 'delete-has-items'; name: string; items: number }
  | { kind: 'delete-forum'; name: string; items: number }
  | { kind: 'delete-ok'; name: string; columns: number };

interface IProps {
  dialog: CategoryDialog;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
  // "Esconder em vez disso" (remover coluna com dados).
  onHide: () => void;
  // "Ver os N itens" (excluir categoria que tem itens).
  onViewItems: () => void;
}

/**
 * As confirmações do construtor de categoria: remover coluna com dados, mudar
 * tipo com perda, perda que só o servidor viu e os três casos de excluir
 * categoria (tem itens, veio do fórum, vazia e do app: digitar o nome).
 */
const CategoryConfirm = ({
  dialog,
  busy,
  error,
  onCancel,
  onConfirm,
  onHide,
  onViewItems,
}: IProps) => {
  const handles = useCssHandles(ItemCategoryConfirmHandles);
  const base = useId();
  const [typed, setTyped] = useState('');
  const acts = (children: React.ReactNode) => (
    <div className={handles.itemCatConfActs}>{children}</div>
  );
  const note = (text: React.ReactNode) => (
    <p
      className={`${handles.itemCatConfNote} ${applyModifiers(handles.itemCatConfNote, 'warn')}`}
      role="alert"
    >
      <AlertIcon />
      <span>{text}</span>
    </p>
  );
  const errorNote = error && (
    <p className={handles.itemCatConfNote} role="alert">
      <AlertIcon />
      <span>{error}</span>
    </p>
  );

  let eyebrow = '';
  let title = '';
  let body: React.ReactNode = null;

  switch (dialog.kind) {
    case 'remove':
      eyebrow = 'Remover coluna';
      title = `Remover “${dialog.label}”?`;
      body = (
        <>
          <p>
            <strong>
              {plural(dialog.count, 'item perde', 'itens perdem')} o valor
            </strong>{' '}
            desta coluna. A remoção vale quando você salvar a categoria; até lá,
            Cancelar desfaz.
          </p>
          <ul className={handles.itemCatConfList}>
            {dialog.examples.map((example) => (
              <li key={example}>{example}</li>
            ))}
            {dialog.count > dialog.examples.length && (
              <li data-more>
                … e mais {dialog.count - dialog.examples.length}
              </li>
            )}
          </ul>
          <p>
            Prefere guardar os dados? Esconda a coluna da tabela: ela some para
            o visitante e os valores ficam.
          </p>
          {acts(
            <>
              <span className={handles.itemCatConfGrow}>
                <ItemButton
                  variant="ghost"
                  icon={<EyeOffIcon />}
                  onClick={onHide}
                >
                  Esconder em vez disso
                </ItemButton>
              </span>
              <ItemButton onClick={onCancel}>Cancelar</ItemButton>
              <ItemButton variant="danger" onClick={onConfirm}>
                Remover e apagar {plural(dialog.count, 'valor', 'valores')}
              </ItemButton>
            </>
          )}
        </>
      );
      break;
    case 'type':
      eyebrow = 'Mudar tipo';
      title = `Mudar “${dialog.label}” para ${COLUMN_TYPE_LABELS[dialog.to]}?`;
      body = (
        <>
          <p className={handles.itemCatConfType}>
            <span>{COLUMN_TYPE_LABELS[dialog.from]}</span>
            <ChevronRightIcon />
            <span>{COLUMN_TYPE_LABELS[dialog.to]}</span>
          </p>
          <div className={handles.itemCatConfBig}>
            <div>
              <b className={handles.itemCatConfNum}>{dialog.converted}</b>
              <span>
                {dialog.converted === 1
                  ? 'valor converte'
                  : 'valores convertem'}
              </span>
            </div>
            <div>
              <b
                className={`${handles.itemCatConfNum}${
                  dialog.lost
                    ? ` ${applyModifiers(handles.itemCatConfNum, 'lose')}`
                    : ''
                }`}
              >
                {dialog.lost}
              </b>
              <span>
                {dialog.lost === 1 ? 'valor se perde' : 'valores se perdem'}
              </span>
            </div>
            <div>
              <b className={handles.itemCatConfNum}>{dialog.empty}</b>
              <span>vazios, sem efeito</span>
            </div>
          </div>
          {dialog.examples.some((e) => e.result === null) && (
            <div>
              <p className={handles.itemCatConfCap}>
                Perdem o valor (não viram{' '}
                {COLUMN_TYPE_LABELS[dialog.to].toLowerCase()}):
              </p>
              <ul className={handles.itemCatConfList}>
                {dialog.examples
                  .filter((e) => e.result === null)
                  .map((e) => (
                    <li key={e.value}>“{e.value}”</li>
                  ))}
              </ul>
            </div>
          )}
          {dialog.examples.some((e) => e.result !== null) && (
            <div>
              <p className={handles.itemCatConfCap}>Exemplos que convertem:</p>
              <ul className={handles.itemCatConfList}>
                {dialog.examples
                  .filter((e) => e.result !== null)
                  .map((e) => (
                    <li key={e.value} data-ok>
                      “{e.value}” → {String(e.result)}
                    </li>
                  ))}
              </ul>
            </div>
          )}
          {dialog.to === 'select' && (
            <p>
              Os valores distintos viram as opções da lista; revise a ordem
              depois.
            </p>
          )}
          {acts(
            <>
              <ItemButton onClick={onCancel}>
                Manter {COLUMN_TYPE_LABELS[dialog.from]}
              </ItemButton>
              <ItemButton
                variant={dialog.lost ? 'danger' : 'primary'}
                onClick={onConfirm}
              >
                {dialog.lost ? `Mudar e perder ${dialog.lost}` : 'Mudar tipo'}
              </ItemButton>
            </>
          )}
        </>
      );
      break;
    case 'saveLoss':
      eyebrow = 'Salvar categoria';
      title = 'Salvar apaga valores';
      body = (
        <>
          {note(dialog.message)}
          <p>Isso não pode ser desfeito.</p>
          {errorNote}
          {acts(
            <>
              <ItemButton onClick={onCancel}>Voltar</ItemButton>
              <ItemButton variant="danger" disabled={busy} onClick={onConfirm}>
                {busy ? 'Salvando…' : 'Apagar valores e salvar'}
              </ItemButton>
            </>
          )}
        </>
      );
      break;
    case 'delete-has-items':
      eyebrow = 'Excluir categoria';
      title = `Não dá para excluir “${dialog.name}”`;
      body = (
        <>
          {note(
            <>
              Esta categoria tem{' '}
              <strong>{plural(dialog.items, 'item', 'itens')}</strong>.
            </>
          )}
          <p>
            Só categorias vazias podem ser excluídas. Exclua os itens ou mova-os
            para outra categoria pelo editor de cada item.
          </p>
          {acts(
            <>
              <ItemButton onClick={onViewItems}>
                Ver {dialog.items === 1 ? 'o item' : `os ${dialog.items} itens`}
              </ItemButton>
              <ItemButton variant="primary" onClick={onCancel}>
                Entendi
              </ItemButton>
            </>
          )}
        </>
      );
      break;
    case 'delete-forum':
      eyebrow = 'Excluir categoria';
      title = `Não dá para excluir “${dialog.name}”`;
      body = (
        <>
          {note(
            <>
              Categoria importada do fórum, com{' '}
              <strong>{plural(dialog.items, 'item', 'itens')}</strong>.
            </>
          )}
          <p>
            Categorias do fórum não são excluídas aqui: a próxima importação as
            traria de volta.
          </p>
          {acts(
            <ItemButton variant="primary" onClick={onCancel}>
              Entendi
            </ItemButton>
          )}
        </>
      );
      break;
    case 'delete-ok': {
      const matches = typed.trim() === dialog.name;
      eyebrow = 'Excluir categoria';
      title = `Excluir “${dialog.name}”?`;
      body = (
        <form
          className={handles.itemCatConfForm}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (matches && !busy) onConfirm();
          }}
        >
          <p>
            A categoria está vazia e foi criada pela staff. Ela sai da régua de
            lojas, com {plural(dialog.columns, 'coluna', 'colunas')}. Esta ação
            não pode ser desfeita.
          </p>
          {errorNote}
          <ItemField
            label={`Para confirmar, digite o nome: ${dialog.name}`}
            htmlFor={`${base}-name`}
          >
            <input
              id={`${base}-name`}
              data-autofocus
              autoComplete="off"
              value={typed}
              disabled={busy}
              onChange={(e) => setTyped(e.target.value)}
            />
          </ItemField>
          {acts(
            <>
              <ItemButton disabled={busy} onClick={onCancel}>
                Cancelar
              </ItemButton>
              <ItemButton
                type="submit"
                variant="danger"
                icon={<TrashIcon />}
                disabled={!matches || busy}
              >
                {busy ? 'Excluindo…' : 'Excluir categoria'}
              </ItemButton>
            </>
          )}
        </form>
      );
      break;
    }
  }

  return (
    <Modal isOpen onClose={onCancel} eyebrow={eyebrow} title={title}>
      <div className={handles.itemCatConf}>{body}</div>
    </Modal>
  );
};

export default CategoryConfirm;
