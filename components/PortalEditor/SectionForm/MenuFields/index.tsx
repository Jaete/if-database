'use client';

import type { IPortalNavItem, PortalViewer } from '@/db/portal/portal';
import {
  PORTAL_LIST_MAX,
  PORTAL_LIST_MIN,
  PORTAL_TEXT,
} from '@/lib/portalLimits';
import {
  PORTAL_VIEWERS,
  PORTAL_VIEWER_KEYS,
  isPortalViewer,
} from '@/lib/portalViewers';
import { navOpensNewTabByDefault } from '@/lib/portalView';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../../usePortalEditor';
import { portalAnchorSuggestions } from '../../sections';
import { moveItem, newItemId, removeItem } from '../../listOps';
import { portalFieldId } from '../../paths';
import LinkField from '../../../LinkField';
import ListEditor from '../../../ListEditor';
import SelectField from '../../../SelectField';
import SwitchField from '../../../SwitchField';
import SymbolField from '../../../SymbolField';
import TextField from '../../../TextField';
import SectionFormHandles from '../handles';

interface IProps {
  editor: PortalEditorApi;
}

const VIEWER_PREFIX = 'viewer:';

// Only forum paths and https links leave the page; anchors stay in it.
const navigates = (href: string) =>
  href.startsWith('/') || /^https:\/\//i.test(href);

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
  const viewerTitle = (key: string) =>
    isPortalViewer(key) ? PORTAL_VIEWERS[key].label : key;

  // One select drives both fields: '' navigates, `viewer:<key>` opens an
  // embed, anything else is a dialog key.
  const clickValue = (item: IPortalNavItem) =>
    item.viewer ? `${VIEWER_PREFIX}${item.viewer}` : (item.section ?? '');
  const setClick = (id: string, value: string) =>
    editor.changeListAt<IPortalNavItem>('nav', (list) =>
      list.map((item) => {
        if (item.id !== id) return item;
        const rest: IPortalNavItem = { ...item };
        delete rest.section;
        delete rest.viewer;
        if (value) delete rest.newTab;
        if (value.startsWith(VIEWER_PREFIX)) {
          return {
            ...rest,
            href: '',
            viewer: value.slice(VIEWER_PREFIX.length) as PortalViewer,
          };
        }
        return value ? { ...rest, section: value } : rest;
      })
    );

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
        item.viewer
          ? `Abre o visualizador “${viewerTitle(item.viewer)}”`
          : item.section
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
              value={clickValue(item)}
              options={[
                { value: '', label: 'Navegar pelo link' },
                ...dialogs.map(([key, section]) => ({
                  value: key,
                  label: `Abrir o diálogo “${section.title}”`,
                })),
                ...PORTAL_VIEWER_KEYS.map((key) => ({
                  value: `${VIEWER_PREFIX}${key}`,
                  label: `Abrir o visualizador “${PORTAL_VIEWERS[key].label}”`,
                })),
                // Viewer the app no longer has: keep the value visible, flagged.
                ...(item.viewer && !isPortalViewer(item.viewer)
                  ? [
                      {
                        value: `${VIEWER_PREFIX}${item.viewer}`,
                        label: `${item.viewer} (inexistente)`,
                      },
                    ]
                  : []),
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
              onChange={(value) => setClick(item.id, value)}
              error={
                editor.errorOf(path('section')) ??
                editor.errorOf(path('viewer'))
              }
            />
            {!item.viewer && (
              <LinkField
                id={portalFieldId(path('href'))}
                label="Link"
                anyHash={item.section !== undefined}
                suggestions={portalAnchorSuggestions(content)}
                value={item.href}
                onChange={(value) => editor.edit(path('href'), value)}
                error={editor.errorOf(path('href'))}
              />
            )}
            {!item.viewer && !item.section && navigates(item.href) && (
              <SwitchField
                id={portalFieldId(path('newTab'))}
                label="Abrir em nova aba"
                hint="Desligado, o link abre na mesma aba do fórum."
                checked={item.newTab ?? navOpensNewTabByDefault(item.href)}
                onChange={(checked) => editor.edit(path('newTab'), checked)}
                error={editor.errorOf(path('newTab'))}
              />
            )}
          </div>
        );
      }}
    />
  );
};

export default MenuFields;
