'use client';

import type { IShopView } from '@/lib/itemCatalog';
import { useCssHandles } from '@/hooks/useCssHandles';
import { CheckIcon, CloseIcon, PencilIcon, TrashIcon } from '../Icons';
import ConfirmModal from '../ConfirmModal';
import ItemButton from '../ItemButton';
import ItemIconButton from '../ItemButton/IconButton';
import ItemField from '../ItemField';
import Modal from '../Modal';
import { useShopManager } from './useShopManager';
import ShopManagerHandles from './handles';
import '@/styles/components/shopManager.scss';

interface IProps {
  shops: IShopView[];
  onChanged: () => void | Promise<void>;
  onCreated?: (shop: IShopView) => void;
  onClose: () => void;
}

const ShopManager = ({ shops, onChanged, onCreated, onClose }: IProps) => {
  const handles = useCssHandles(ShopManagerHandles);
  const mgr = useShopManager({ shops, onChanged, onCreated });

  return (
    <>
      <Modal isOpen onClose={onClose} title="Seções da loja">
        <div className={handles.shopMgr}>
          <p className={handles.shopMgrHint}>
            As seções fixas (Armas, Armaduras…) não podem ser alteradas. As
            seções criadas aqui aparecem na régua, nos seletores e nos filtros.
          </p>

          {mgr.customShops.length === 0 ? (
            <p className={handles.shopMgrEmpty}>Nenhuma seção criada ainda.</p>
          ) : (
            <ul className={handles.shopMgrList}>
              {mgr.customShops.map((shop) => (
                <li key={shop.id} className={handles.shopMgrItem}>
                  {mgr.renamingKey === shop.id ? (
                    <form
                      className={handles.shopMgrRenameForm}
                      onSubmit={(e) => {
                        e.preventDefault();
                        void mgr.saveRename();
                      }}
                    >
                      <input
                        className={handles.shopMgrRenameInput}
                        value={mgr.renameValue}
                        autoFocus
                        aria-label="Novo nome da seção"
                        onChange={(e) => mgr.setRenameValue(e.target.value)}
                      />
                      <ItemButton
                        small
                        variant="primary"
                        type="submit"
                        disabled={mgr.renameSaving}
                      >
                        <CheckIcon />
                      </ItemButton>
                      <ItemIconButton
                        label="Cancelar renomear"
                        onClick={mgr.cancelRename}
                      >
                        <CloseIcon />
                      </ItemIconButton>
                      {mgr.renameError && (
                        <span role="alert">{mgr.renameError}</span>
                      )}
                    </form>
                  ) : (
                    <>
                      <span className={handles.shopMgrItemName}>
                        {shop.name}
                      </span>
                      <span className={handles.shopMgrItemActions}>
                        <ItemIconButton
                          label={`Renomear ${shop.name}`}
                          onClick={() => mgr.startRename(shop)}
                        >
                          <PencilIcon />
                        </ItemIconButton>
                        <ItemIconButton
                          label={`Excluir ${shop.name}`}
                          danger
                          onClick={() => mgr.startDelete(shop.id)}
                        >
                          <TrashIcon />
                        </ItemIconButton>
                      </span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}

          <div className={handles.shopMgrCreate}>
            <form
              className={handles.shopMgrCreateRow}
              onSubmit={(e) => void mgr.submitCreate(e)}
            >
              <ItemField
                label="Nova seção"
                htmlFor="shop-mgr-name"
                error={mgr.createError}
              >
                <input
                  id="shop-mgr-name"
                  className={handles.shopMgrCreateInput}
                  value={mgr.newName}
                  placeholder="Nome da seção"
                  onChange={(e) => mgr.setNewName(e.target.value)}
                />
              </ItemField>
              <ItemButton
                variant="primary"
                type="submit"
                disabled={mgr.creating}
              >
                Criar
              </ItemButton>
            </form>
          </div>
        </div>
      </Modal>

      {mgr.deletingKey && (
        <ConfirmModal
          isOpen
          title="Excluir seção"
          message={
            mgr.deleteError ??
            `Excluir "${shops.find((s) => s.id === mgr.deletingKey)?.name ?? mgr.deletingKey}"? Esta ação não pode ser desfeita.`
          }
          confirmLabel="Excluir"
          onConfirm={() => void mgr.confirmDelete()}
          onClose={mgr.cancelDelete}
        />
      )}
    </>
  );
};

export default ShopManager;
