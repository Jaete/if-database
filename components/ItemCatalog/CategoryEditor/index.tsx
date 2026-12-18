'use client';

import { useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import {
  GLOSSARY_NAMES,
  splitProperty,
  type ICatalog,
  type ICategoryView,
} from '@/lib/itemCatalog';
import { shopOf } from '@/lib/itemCatalog';
import {
  AlertIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CloseIcon,
  PlusIcon,
  TrashIcon,
} from '../../Icons';
import ItemButton from '../../ItemButton';
import ItemIconButton from '../../ItemButton/IconButton';
import ItemField from '../../ItemField';
import ItemImageField from '../../ItemImageField';
import ItemSlotDoll from '../../ItemSlotDoll';
import Modal from '../../Modal';
import EditorHandles from '../ItemEditor/handles';
import { useCategoryEditor } from './useCategoryEditor';
import ItemCategoryEditorHandles from './handles';
import '@/styles/components/itemEditor.scss';

interface IProps {
  category: ICategoryView;
  catalog: ICatalog;
  onClose: () => void;
  onSaved: (message: string) => void | Promise<void>;
  onReleased: () => void | Promise<void>;
}

/**
 * O editor da categoria: banner, descrição, propriedades, slots padrão e as
 * colunas extras. Remover ou renomear coluna com dados pede confirmação, com a
 * contagem de itens que perdem o valor.
 */
const CategoryEditor = ({
  category,
  catalog,
  onClose,
  onSaved,
  onReleased,
}: IProps) => {
  const handles = useCssHandles(ItemCategoryEditorHandles);
  const shared = useCssHandles(EditorHandles);
  const ed = useCategoryEditor({ category, onSaved, onClose, onReleased });
  const [propName, setPropName] = useState('');
  const [propValue, setPropValue] = useState('');
  const err = (key: string) => (ed.tried ? (ed.errors[key] ?? null) : null);
  const rel = (field: string) => ({
    curated: ed.isCurated(field),
    onRelease: () => void ed.release(field),
  });
  const itemCount = catalog.items.filter(
    (i) => i.categoryId === category._id
  ).length;

  const addProperty = () => {
    const name = propName.trim();
    if (!name) return;
    const value = propValue.trim();
    ed.setProperties([...ed.properties, value ? `${name}: ${value}` : name]);
    setPropName('');
    setPropValue('');
  };
  const moveColumn = (i: number, dir: -1 | 1) => {
    const next = [...ed.extras];
    [next[i], next[i + dir]] = [next[i + dir], next[i]];
    ed.setExtras(next);
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      variant="sheet"
      className={shared.itemEdModalMd}
      eyebrow={`Editar categoria · ${shopOf(category.topic).label}`}
      title={ed.name || category.name}
    >
      <div className={handles.itemCatEd}>
        <section className={shared.itemEdSec}>
          <div className={shared.itemEdGrid2}>
            <ItemField
              label="Nome"
              htmlFor="item-cat-name"
              required
              error={err('name')}
              {...rel('name')}
            >
              <input
                id="item-cat-name"
                value={ed.name}
                onChange={(e) => ed.setName(e.target.value)}
              />
            </ItemField>
            <ItemField
              className={shared.itemEdSpanAll}
              label="Banner"
              hint="Retrato 392 × 588 (2:3). Também é o ícone dos itens que não têm um próprio."
              {...rel('banner')}
            >
              <ItemImageField
                label="Banner da categoria (URL)"
                aspect="portrait"
                value={ed.banner}
                onChange={ed.setBanner}
              />
            </ItemField>
            <ItemField
              className={shared.itemEdSpanAll}
              label="Descrição"
              htmlFor="item-cat-desc"
              {...rel('description')}
            >
              <textarea
                id="item-cat-desc"
                value={ed.description}
                onChange={(e) => ed.setDescription(e.target.value)}
              />
            </ItemField>
          </div>
        </section>

        <section className={shared.itemEdSec}>
          <h3 className={shared.itemEdSecTitle}>Propriedades</h3>
          <p className={shared.itemEdHint}>
            Aparecem como chips; as que têm regra no glossário mostram o texto
            ao passar o mouse.
          </p>
          <ItemField label="" {...rel('properties')}>
            <ul className={handles.itemCatEdProps}>
              {ed.properties.length === 0 && <li>Nenhuma propriedade.</li>}
              {ed.properties.map((property, i) => {
                const { name, value } = splitProperty(property);
                return (
                  <li
                    key={`${property}-${i}`}
                    className={handles.itemCatEdProp}
                  >
                    {name}
                    {value && <em>{value}</em>}
                    <ItemIconButton
                      label={`Remover ${name}`}
                      onClick={() =>
                        ed.setProperties(
                          ed.properties.filter((_, n) => n !== i)
                        )
                      }
                    >
                      <CloseIcon />
                    </ItemIconButton>
                  </li>
                );
              })}
            </ul>
          </ItemField>
          <div className={handles.itemCatEdAdd}>
            <ItemField label="Propriedade" htmlFor="item-cat-prop">
              <input
                id="item-cat-prop"
                list="item-cat-prop-list"
                value={propName}
                onChange={(e) => setPropName(e.target.value)}
              />
              <datalist id="item-cat-prop-list">
                {GLOSSARY_NAMES.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            </ItemField>
            <ItemField label="Valor (opcional)" htmlFor="item-cat-pval">
              <input
                id="item-cat-pval"
                value={propValue}
                placeholder="45m a 182m"
                onChange={(e) => setPropValue(e.target.value)}
              />
            </ItemField>
            <ItemButton icon={<PlusIcon />} onClick={addProperty}>
              Adicionar
            </ItemButton>
          </div>
        </section>

        <section className={shared.itemEdSec}>
          <h3 className={shared.itemEdSecTitle}>Slots padrão</h3>
          <p className={shared.itemEdHint}>
            Valem só para itens novos desta categoria; os que já existem não
            mudam.
          </p>
          <ItemField label="" {...rel('defaultSlots')}>
            <ItemSlotDoll
              label="Slots padrão"
              value={ed.slots}
              onChange={ed.setSlots}
              twoHanded={ed.twoHanded}
              onTwoHandedChange={ed.setTwoHanded}
            />
          </ItemField>
        </section>

        <section className={shared.itemEdSec}>
          <h3 className={shared.itemEdSecTitle}>Colunas</h3>
          {ed.columnsLocked ? (
            <>
              <p className={shared.itemEdHint}>
                Esta categoria tem colunas próprias; a edição delas chega em
                breve. Por enquanto são só para leitura.
              </p>
              <div className={handles.itemCatEdFixed}>
                {category.columnDefs.map((def) => (
                  <span key={def.id} className={handles.itemCatEdFixedChip}>
                    {def.label}
                  </span>
                ))}
              </div>
            </>
          ) : (
            <>
              <p className={shared.itemEdHint}>
                As fixas são só para leitura. As extras viram campos no editor
                de item e colunas na tabela. Renomear ou remover uma coluna que
                tem valor apaga esse valor dos itens, e pede confirmação.
              </p>
              <div className={handles.itemCatEdFixed}>
                {ed.fixed.map((label) => (
                  <span key={label} className={handles.itemCatEdFixedChip}>
                    {label}
                  </span>
                ))}
              </div>
              <ItemField label="" error={err('columns')} {...rel('columns')}>
                <div>
                  {ed.extras.map((label, i) => (
                    <div key={i} className={handles.itemCatEdCol}>
                      <input
                        aria-label={`Rótulo da coluna ${i + 1}`}
                        value={label}
                        onChange={(e) =>
                          ed.setExtras(
                            ed.extras.map((l, n) =>
                              n === i ? e.target.value : l
                            )
                          )
                        }
                      />
                      <span className={handles.itemCatEdColActs}>
                        <ItemIconButton
                          label="Subir coluna"
                          disabled={i === 0}
                          onClick={() => moveColumn(i, -1)}
                        >
                          <ChevronUpIcon />
                        </ItemIconButton>
                        <ItemIconButton
                          label="Descer coluna"
                          disabled={i === ed.extras.length - 1}
                          onClick={() => moveColumn(i, 1)}
                        >
                          <ChevronDownIcon />
                        </ItemIconButton>
                        <ItemIconButton
                          danger
                          label="Remover coluna"
                          onClick={() =>
                            ed.setExtras(ed.extras.filter((_, n) => n !== i))
                          }
                        >
                          <TrashIcon />
                        </ItemIconButton>
                      </span>
                    </div>
                  ))}
                </div>
              </ItemField>
              <ItemButton
                variant="ghost"
                small
                icon={<PlusIcon />}
                onClick={() => ed.setExtras([...ed.extras, ''])}
              >
                Nova coluna
              </ItemButton>
            </>
          )}
        </section>
      </div>

      {ed.impact && (
        <div
          className={handles.itemCatEdConfirm}
          role="alertdialog"
          aria-label="Confirmar perda de dados"
        >
          <p className={handles.itemCatEdConfirmText}>
            <AlertIcon />
            {ed.impact
              .map(
                (d) =>
                  `“${d.label}”${d.renamedTo ? ` (renomeada para “${d.renamedTo}”)` : ''}: ${d.items} ${d.items === 1 ? 'item perde' : 'itens perdem'} o valor`
              )
              .join('; ')}
            . Isso não pode ser desfeito.
          </p>
          <ItemButton onClick={ed.clearImpact}>Voltar</ItemButton>
          <ItemButton variant="danger" onClick={ed.saveConfirmed}>
            Apagar valores e salvar
          </ItemButton>
        </div>
      )}

      <div className={shared.itemEdFoot}>
        <div className={shared.itemEdFootGrow}>
          {ed.submitError ? (
            <span className={shared.itemEdFootError} role="alert">
              <AlertIcon />
              {ed.submitError}
            </span>
          ) : (
            <span className={shared.itemEdFootNote} role="status">
              {ed.notice ??
                `${category.isApp ? 'Categoria do app' : `Fonte: ${category.topic}`} · ${itemCount} ${itemCount === 1 ? 'item' : 'itens'} nesta categoria`}
            </span>
          )}
        </div>
        <ItemButton onClick={onClose}>Cancelar</ItemButton>
        <ItemButton
          variant="primary"
          disabled={ed.saving || !!ed.impact}
          onClick={ed.save}
        >
          {ed.saving ? 'Salvando…' : 'Salvar categoria'}
        </ItemButton>
      </div>
    </Modal>
  );
};

export default CategoryEditor;
