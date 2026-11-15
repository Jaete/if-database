'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { AlertIcon, ChevronRightIcon } from '../../Icons';
import ItemButton from '../../ItemButton';
import Modal from '../../Modal';
import Skeleton, { SkeletonStatus } from '../../Skeleton';
import { useImportModal, type ImportFilter } from './useImportModal';
import ItemImportHandles from './handles';
import '@/styles/components/itemImport.scss';

interface IProps {
  onClose: () => void;
  // Depois de gravar: relê o catálogo.
  onApplied: () => void | Promise<void>;
}

const STATUS_LABEL = {
  created: 'novo',
  updated: 'muda',
  protected: 'protegido',
  offShop: 'saiu da loja',
  unchanged: 'igual',
} as const;

const STEPS = ['Ler', 'Revisar', 'Aplicar'] as const;

/**
 * Importação do fórum pelo app, em três passos: Ler (a prévia, sem gravar),
 * Revisar (o que é novo, muda, saiu ou ficou protegido) e Aplicar.
 */
const ImportModal = ({ onClose, onApplied }: IProps) => {
  const handles = useCssHandles(ItemImportHandles);
  const imp = useImportModal(onApplied);
  const current =
    imp.phase === 'reading' || imp.phase === 'error'
      ? 0
      : imp.phase === 'review'
        ? 1
        : 2;
  const withWarning = new Set(
    (imp.preview?.warnings ?? []).flatMap((w) => (w.item ? [w.item] : []))
  );

  const steps = (
    <ol className={handles.itemImpSteps} aria-label="Passos">
      {STEPS.map((label, i) => (
        <li
          key={label}
          className={handles.itemImpStep}
          aria-current={i === current ? 'step' : undefined}
        >
          <b>{i + 1}</b>
          {label}
        </li>
      ))}
    </ol>
  );

  const tiles: { key: ImportFilter; label: string; value: number }[] = [
    { key: 'created', label: 'Novos', value: imp.counts.created },
    { key: 'updated', label: 'Alterados', value: imp.counts.updated },
    { key: 'offShop', label: 'Saíram da loja', value: imp.counts.offShop },
    { key: 'protected', label: 'Protegidos', value: imp.counts.protected },
    { key: 'warnings', label: 'Avisos', value: imp.counts.warnings },
  ];

  let body;
  if (imp.phase === 'reading') {
    body = (
      <div className={handles.itemImp}>
        {steps}
        <div className={handles.itemImpReading}>
          <SkeletonStatus>Lendo as lojas do fórum…</SkeletonStatus>
          <p>
            Lendo as lojas do fórum (t17, t18, t20, t24, t53) e o tópico de
            efeitos (t280). Pode levar alguns segundos.
          </p>
          {[
            'Armas',
            'Armaduras',
            'Itens',
            'Diversas',
            'Livraria',
            'Efeitos',
          ].map((l) => (
            <div key={l}>
              <span>{l}</span>
              <Skeleton>lendo…</Skeleton>
            </div>
          ))}
        </div>
      </div>
    );
  } else if (imp.phase === 'error') {
    body = (
      <div className={handles.itemImp}>
        {steps}
        <div className={handles.itemImpWarns} role="alert">
          <h4>Não foi possível ler a prévia</h4>
          <p>{imp.error}</p>
        </div>
      </div>
    );
  } else if (imp.phase === 'done' && imp.applied) {
    const r = imp.applied.report;
    const created = r.items.created + r.effects.created + r.categories.created;
    const updated = r.items.updated + r.effects.updated + r.categories.updated;
    const offShop = r.items.offShop + r.effects.offShop + r.categories.offShop;
    const kept =
      r.items.blockedFields +
      r.effects.blockedFields +
      r.categories.blockedFields;
    body = (
      <div className={handles.itemImpDone}>
        <span
          className={`${handles.itemImpStatus} ${applyModifiers(handles.itemImpStatus, 'created')}`}
        >
          concluída
        </span>
        <h3>
          {created + updated + offShop}{' '}
          {created + updated + offShop === 1
            ? 'mudança gravada'
            : 'mudanças gravadas'}
        </h3>
        <p>
          {created} {created === 1 ? 'novo' : 'novos'}, {updated}{' '}
          {updated === 1 ? 'atualizado' : 'atualizados'}, {offShop}{' '}
          {offShop === 1 ? 'saiu' : 'saíram'} da loja. {kept}{' '}
          {kept === 1
            ? 'campo protegido manteve'
            : 'campos protegidos mantiveram'}{' '}
          o valor do app. Os itens com aviso ficam marcados como “revisar” no
          catálogo.
        </p>
        <ItemButton variant="primary" onClick={onClose}>
          Voltar ao catálogo
        </ItemButton>
      </div>
    );
  } else {
    body = (
      <div className={handles.itemImp}>
        {steps}
        <div
          className={handles.itemImpTiles}
          role="group"
          aria-label="Filtrar por situação"
        >
          {tiles.map((t) => (
            <button
              key={t.key}
              type="button"
              className={handles.itemImpTile}
              aria-pressed={imp.filter === t.key}
              onClick={() => imp.setFilter(t.key)}
            >
              <b>{t.value}</b>
              {t.label}
            </button>
          ))}
        </div>

        {(imp.filter === 'all' || imp.filter === 'warnings') &&
          (imp.preview?.warnings.length ?? 0) > 0 && (
            <div className={handles.itemImpWarns}>
              <h4>
                {imp.preview?.warnings.length}{' '}
                {imp.preview?.warnings.length === 1 ? 'aviso' : 'avisos'}
              </h4>
              <ul>
                {imp.preview?.warnings.map((w, i) => (
                  <li key={i}>
                    {w.item && <b>{w.item}: </b>}
                    {w.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

        {imp.filter !== 'warnings' && (
          <div className={handles.itemImpBar}>
            <span>Por categoria</span>
            {imp.filter === 'all' ? (
              <label className={handles.itemImpCheck}>
                <input
                  type="checkbox"
                  checked={imp.showUnchanged}
                  onChange={(e) => imp.setShowUnchanged(e.target.checked)}
                />
                Mostrar inalterados ({imp.counts.unchanged})
              </label>
            ) : (
              <button
                type="button"
                className={handles.itemImpLink}
                onClick={() => imp.setFilter(imp.filter)}
              >
                Ver tudo
              </button>
            )}
          </div>
        )}

        {imp.filter !== 'warnings' && imp.groups.length === 0 && (
          <p className={handles.itemImpEmpty}>
            {imp.toApply === 0 && imp.filter === 'all'
              ? 'Tudo em dia: nada mudou no fórum desde a última importação.'
              : 'Nada nesta situação.'}
          </p>
        )}

        {imp.filter !== 'warnings' &&
          imp.groups.map((group) => (
            <details key={group.label} className={handles.itemImpGroup} open>
              <summary className={handles.itemImpGroupHead}>
                <ChevronRightIcon aria-hidden="true" />
                <h4 className={handles.itemImpGroupName}>{group.label}</h4>
                <span>
                  {group.rows.length}{' '}
                  {group.rows.length === 1 ? 'registro' : 'registros'}
                </span>
              </summary>
              <table className={handles.itemImpTable}>
                <thead>
                  <tr>
                    <th scope="col">Situação</th>
                    <th scope="col">Nome</th>
                    <th scope="col">Mudanças</th>
                  </tr>
                </thead>
                <tbody>
                  {group.rows.map((row) => (
                    <tr key={`${row.entity}-${row.key}`}>
                      <td>
                        <span
                          className={`${handles.itemImpStatus} ${applyModifiers(handles.itemImpStatus, row.status)}`}
                        >
                          {STATUS_LABEL[row.status]}
                        </span>
                      </td>
                      <td className={handles.itemImpName}>
                        {row.name}
                        {row.status === 'created' &&
                          withWarning.has(row.name) && (
                            <span className={handles.itemImpFlag}>
                              <AlertIcon />
                              entra com aviso
                            </span>
                          )}
                      </td>
                      <td className={handles.itemImpChanges}>
                        {row.status === 'unchanged' && (
                          <span>Sem mudanças.</span>
                        )}
                        {row.status === 'offShop' && (
                          <span>
                            Não está mais no fórum. Sai do catálogo; as fichas
                            mantêm a cópia.
                          </span>
                        )}
                        {row.changes.map((c) => (
                          <div key={c.field} className={handles.itemImpChange}>
                            <span className={handles.itemImpChangeKey}>
                              {c.label}
                            </span>
                            <span>
                              {c.protected ? (
                                <>
                                  <span
                                    className={`${handles.itemImpStatus} ${applyModifiers(handles.itemImpStatus, 'protected')}`}
                                  >
                                    protegido
                                  </span>
                                  <span className={handles.itemImpKeep}>
                                    Editado no app: mantém <b>{c.before}</b>. O
                                    fórum diz <b>{c.after}</b>.
                                  </span>
                                </>
                              ) : row.status === 'created' ? (
                                <ins>{c.after}</ins>
                              ) : (
                                <>
                                  <del>{c.before}</del>
                                  <span aria-hidden="true"> → </span>
                                  <span className={handles.itemImpSr}>
                                    para
                                  </span>
                                  <ins>{c.after}</ins>
                                </>
                              )}
                            </span>
                          </div>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          ))}
      </div>
    );
  }

  const done = imp.phase === 'done';
  return (
    <Modal
      isOpen
      onClose={onClose}
      variant="sheet"
      eyebrow="Importar do fórum"
      title={
        done
          ? 'Importação aplicada'
          : imp.phase === 'reading'
            ? 'Lendo as lojas…'
            : 'Prévia da importação'
      }
    >
      {body}
      {!done && (
        <div className={handles.itemImpFoot}>
          <div>
            {imp.error && imp.phase !== 'error' ? (
              <span className={handles.itemImpFootError} role="alert">
                <AlertIcon />
                {imp.error}
              </span>
            ) : (
              <span className={handles.itemImpFootNote}>
                {imp.phase === 'review' || imp.phase === 'applying'
                  ? `Nada é gravado até você aplicar. ${imp.counts.protected} ${
                      imp.counts.protected === 1
                        ? 'registro tem'
                        : 'registros têm'
                    } campo protegido e ${imp.counts.protected === 1 ? 'fica' : 'ficam'} como está.`
                  : 'Nada é gravado nesta etapa.'}
              </span>
            )}
          </div>
          <ItemButton onClick={onClose}>Cancelar</ItemButton>
          {imp.phase === 'error' ? (
            <ItemButton variant="primary" onClick={imp.retry}>
              Tentar de novo
            </ItemButton>
          ) : (
            <ItemButton
              variant="primary"
              disabled={imp.phase !== 'review' || imp.toApply === 0}
              onClick={imp.apply}
            >
              {imp.phase === 'applying'
                ? 'Aplicando…'
                : `Aplicar ${imp.toApply} ${imp.toApply === 1 ? 'mudança' : 'mudanças'}`}
            </ItemButton>
          )}
        </div>
      )}
    </Modal>
  );
};

export default ImportModal;
