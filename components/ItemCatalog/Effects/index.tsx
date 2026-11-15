'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import type { IEffectView } from '@/lib/itemCatalog';
import {
  EFFECT_TYPE_LABELS,
  SCOPES,
  SCOPE_LABELS,
  effectText,
} from '@/lib/itemFormat';
import { PencilIcon } from '../../Icons';
import ItemButton from '../../ItemButton';
import ItemClamp from '../../ItemClamp';
import ItemIconButton from '../../ItemButton/IconButton';
import ItemSearch from '../../ItemSearch';
import ItemState from '../../ItemState';
import ItemEffectsHandles from './handles';

interface IProps {
  effects: IEffectView[];
  total: number;
  query: string;
  onQuery: (value: string) => void;
  scope: string | null;
  onScope: (scope: string | null) => void;
  canEdit: boolean;
  onEdit: (key: string) => void;
  onOpenItem: (slug: string) => void;
}

const SHOWN_USERS = 6;

/** A aba de efeitos: o texto completo de cada um e quais itens o usam. */
const Effects = ({
  effects,
  total,
  query,
  onQuery,
  scope,
  onScope,
  canEdit,
  onEdit,
  onOpenItem,
}: IProps) => {
  const handles = useCssHandles(ItemEffectsHandles);
  const groups = SCOPES.filter((s) => effects.some((e) => e.scope === s));

  return (
    <div>
      <div className={handles.itemFxTools}>
        <ItemSearch
          label="Buscar efeito"
          placeholder="Buscar efeito ou trecho do texto…"
          value={query}
          onChange={onQuery}
        />
        <div className={handles.itemFxScopes} role="group" aria-label="Escopo">
          {[null, ...SCOPES].map((s) => (
            <button
              key={s ?? 'all'}
              type="button"
              className={handles.itemFxScopeChip}
              aria-pressed={scope === s}
              onClick={() => onScope(s)}
            >
              {s ? SCOPE_LABELS[s] : 'Todos'}
            </button>
          ))}
        </div>
      </div>
      <p className={handles.itemFxMeta}>
        {effects.length === total
          ? `${total} efeitos`
          : `${effects.length} de ${total} efeitos`}
      </p>

      {groups.length === 0 ? (
        <ItemState
          title={
            total === 0
              ? 'Nenhum efeito cadastrado'
              : 'Nenhum efeito encontrado'
          }
          actions={
            total > 0 && (
              <ItemButton
                onClick={() => {
                  onQuery('');
                  onScope(null);
                }}
              >
                Limpar busca
              </ItemButton>
            )
          }
        >
          {total === 0
            ? 'Os efeitos nomeados vêm do tópico de refinamento do fórum, pela importação.'
            : `Nada com “${query}”${scope ? ` em ${SCOPE_LABELS[scope as keyof typeof SCOPE_LABELS]}` : ''}.`}
        </ItemState>
      ) : (
        groups.map((s) => {
          const list = effects.filter((e) => e.scope === s);
          return (
            <section key={s} className={handles.itemFxGroup}>
              <div className={handles.itemFxGroupHead}>
                <h3>{SCOPE_LABELS[s]}</h3>
                <span className={handles.itemFxGroupRule} aria-hidden="true" />
                <span>{list.length}</span>
              </div>
              <ul className={handles.itemFxList}>
                {list.map((effect) => (
                  <li key={effect.key} className={handles.itemFxEntry}>
                    <h4>{effect.name}</h4>
                    {canEdit && (
                      <span className={handles.itemFxEntryActs}>
                        <ItemIconButton
                          label={`Editar ${effect.name}`}
                          onClick={() => onEdit(effect.key)}
                        >
                          <PencilIcon />
                        </ItemIconButton>
                      </span>
                    )}
                    <ItemClamp
                      className={handles.itemFxEntryText}
                      text={effect.description}
                      lines={4}
                    />
                    {effect.mechanics.length > 0 && (
                      <span className={handles.itemFxMech}>
                        {effect.mechanics.map((m, i) => (
                          <span key={i}>
                            {EFFECT_TYPE_LABELS[m.type]}: {effectText(m)}
                          </span>
                        ))}
                      </span>
                    )}
                    <span className={handles.itemFxUsed}>
                      {effect.usedBy.length ? (
                        <>
                          Em:{' '}
                          {effect.usedBy.slice(0, SHOWN_USERS).map((u, i) => (
                            <span key={u.slug}>
                              {i > 0 && ', '}
                              <button
                                type="button"
                                className={handles.itemFxUsedLink}
                                onClick={() => onOpenItem(u.slug)}
                              >
                                {u.name}
                              </button>
                            </span>
                          ))}
                          {effect.usedBy.length > SHOWN_USERS &&
                            ` e mais ${effect.usedBy.length - SHOWN_USERS}`}
                        </>
                      ) : (
                        'Nenhum item da loja usa este efeito'
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
    </div>
  );
};

export default Effects;
