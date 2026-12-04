'use client';

import type { IPortalNavItem } from '@/db/portal/portal';
import {
  PORTAL_LIST_MAX,
  PORTAL_LIST_MIN,
  PORTAL_TEXT,
} from '@/lib/portalLimits';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../../usePortalEditor';
import { portalAnchorSuggestions } from '../../sections';
import { moveItem, newItemId, removeItem } from '../../listOps';
import { portalFieldId } from '../../paths';
import LinkField from '../../../LinkField';
import ListEditor from '../../../ListEditor';
import SelectField from '../../../SelectField';
import SymbolField from '../../../SymbolField';
import TextField from '../../../TextField';
import SectionFormHandles from '../handles';

interface IProps {
  editor: PortalEditorApi;
}

/** Menu: os itens da barra do topo (navegam ou abrem um diálogo). */
const MenuFields = ({ editor }: IProps) => {
  const handles = useCssHandles(SectionFormHandles);
  const content = editor.content!;
  const dialogs = Object.entries(content.sections);

  const add = () => {
    const item: IPortalNavItem = {
      id: newItemId('nav'),
      label: '',
      href: '',
      icon: '◇',
    };
    editor.changeListAt<IPortalNavItem>('nav', (list) => [...list, item]);
    editor.openItem(item.id);
  };

  const dialogTitle = (key: string) => content.sections[key]?.title ?? key;

  return (
    <ListEditor<IPortalNavItem>
      id="portal-nav"
      heading="Itens do menu"
      hideHeading
      items={content.nav}
      min={PORTAL_LIST_MIN.nav}
      max={PORTAL_LIST_MAX.nav}
      noun={{ one: 'item', many: 'itens' }}
      addLabel="Adicionar item"
      openIds={editor.openIds}
      onToggle={editor.toggleItem}
      itemTitle={(item) => item.label}
      itemSubtitle={(item) =>
        item.section
          ? `Abre o diálogo “${dialogTitle(item.section)}”`
          : item.href
      }
      itemGlyph={(item) => item.icon}
      errorCount={(_, index) => editor.errorsInItem('nav', index)}
      onAdd={add}
      onMove={(index, delta) =>
        editor.changeListAt<IPortalNavItem>('nav', (list) =>
          moveItem(list, index, delta)
        )
      }
      onRemove={(index) =>
        editor.changeListAt<IPortalNavItem>('nav', (list) =>
          removeItem(list, index)
        )
      }
      renderBody={(item, index) => {
        const path = (field: string) => `nav.${index}.${field}`;
        return (
          <div className={handles.portalEditorGrid}>
            <TextField
              id={portalFieldId(path('label'))}
              label="Rótulo"
              max={PORTAL_TEXT.short}
              value={item.label}
              onChange={(value) => editor.edit(path('label'), value)}
              error={editor.errorOf(path('label'))}
            />
            <SymbolField
              id={portalFieldId(path('icon'))}
              label="Ícone"
              value={item.icon}
              onChange={(value) => editor.edit(path('icon'), value)}
              error={editor.errorOf(path('icon'))}
            />
            <SelectField
              id={portalFieldId(path('section'))}
              label="Ao clicar"
              value={item.section ?? ''}
              options={[
                { value: '', label: 'Navegar pelo link' },
                ...dialogs.map(([key, section]) => ({
                  value: key,
                  label: `Abrir o diálogo “${section.title}”`,
                })),
                // Dialog removed elsewhere: keep the value visible, flagged.
                ...(item.section &&
                !Object.hasOwn(content.sections, item.section)
                  ? [
                      {
                        value: item.section,
                        label: `${item.section} (inexistente)`,
                      },
                    ]
                  : []),
              ]}
              onChange={(value) =>
                editor.edit(path('section'), value || undefined)
              }
              error={editor.errorOf(path('section'))}
            />
            <LinkField
              id={portalFieldId(path('href'))}
              label="Link"
              anyHash={item.section !== undefined}
              suggestions={portalAnchorSuggestions(content)}
              value={item.href}
              onChange={(value) => editor.edit(path('href'), value)}
              error={editor.errorOf(path('href'))}
            />
          </div>
        );
      }}
    />
  );
};

export default MenuFields;
