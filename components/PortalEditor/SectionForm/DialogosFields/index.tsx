'use client';

import { useState } from 'react';
import type { IPortalNavItem, IPortalSection } from '@/db/portal/portal';
import { PORTAL_LIST_MAX, PORTAL_TEXT } from '@/lib/portalLimits';
import { SECTION_KEY } from '@/lib/portalValidate';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../../usePortalEditor';
import {
  dialogKeyProblem,
  type DialogKeyProblem,
  moveEntry,
  nextDialogKey,
  renameKey,
} from '../../listOps';
import { portalFieldId } from '../../paths';
import { listBlocks } from '../../sections';
import ListEditor from '../../../ListEditor';
import TextField from '../../../TextField';
import { useSectionFields } from '../../useSectionFields';
import SectionFormHandles from '../handles';

interface IProps {
  editor: PortalEditorApi;
}

interface IRow {
  /** The dialog key doubles as the item id: it is unique by construction. */
  id: string;
  section: IPortalSection;
}

interface IKeyProps {
  editor: PortalEditorApi;
  dialogKey: string;
  taken: readonly string[];
}

const PROBLEMS = {
  invalid: 'Use só letras minúsculas sem acento, números e hífen (até 32).',
  taken: 'Já existe um diálogo com esse identificador.',
  reserved: 'Esse nome já é de um bloco da home ou da página. Escolha outro.',
} as const;

/**
 * Identifier of a dialog. It is the key of a record, referenced by the menu,
 * so it is edited on its own and applied when the field loses focus (or on
 * Enter): a half-typed name never reaches the content.
 */
const KeyField = ({ editor, dialogKey, taken }: IKeyProps) => {
  const [draft, setDraft] = useState(dialogKey);
  const [problem, setProblem] = useState<DialogKeyProblem>(null);
  const blockIds = listBlocks(editor.content!).map(({ block }) => block.id);
  const used = editor.content!.nav.filter(
    (item) => item.section === dialogKey
  ).length;

  const commit = (refocus = false) => {
    const next = draft.trim();
    const found = dialogKeyProblem(next, dialogKey, taken, blockIds);
    setProblem(found);
    if (found || next === dialogKey) return;
    editor.changeRecord<IPortalSection>('sections', (record) =>
      renameKey(record, dialogKey, next)
    );
    // Menu items that opened the old identifier follow the rename.
    editor.changeListAt<IPortalNavItem>('nav', (list) =>
      list.map((item) =>
        item.section === dialogKey ? { ...item, section: next } : item
      )
    );
    editor.openItem(next);
    // The field remounts under the new key (it is the item id): after Enter
    // the user is still typing there, so hand the focus back.
    if (refocus) {
      requestAnimationFrame(() =>
        document.getElementById(portalFieldId(`sections.${next}`))?.focus()
      );
    }
  };

  return (
    <TextField
      id={portalFieldId(`sections.${dialogKey}`)}
      label="Identificador"
      max={32}
      value={draft}
      hint={
        used > 0
          ? `Usado por ${used} ${used === 1 ? 'item' : 'itens'} do menu; eles acompanham a mudança.`
          : 'Só minúsculas, números e hífen. O menu usa este nome.'
      }
      onChange={(value) => {
        setDraft(value);
        setProblem(null);
      }}
      onBlur={() => commit()}
      onKeyDown={(event) => {
        if (event.key === 'Enter') commit(true);
      }}
      error={
        (problem && PROBLEMS[problem]) ??
        editor.errorOf(`sections.${dialogKey}`)
      }
    />
  );
};

/** Diálogos do menu: as janelas que alguns itens abrem em vez de navegar. */
const DialogosFields = ({ editor }: IProps) => {
  const handles = useCssHandles(SectionFormHandles);
  const f = useSectionFields(editor);
  const { sections } = editor.content!;
  const keys = Object.keys(sections);
  const rows: IRow[] = keys.map((key) => ({ id: key, section: sections[key] }));
  const keyOf = (index: number) => rows[index].id;

  const errorCount = (row: IRow) =>
    editor.visibleErrors.filter(
      (error) =>
        error.path === `sections.${row.id}` ||
        error.path.startsWith(`sections.${row.id}.`)
    ).length;

  const add = () => {
    const key = nextDialogKey([
      ...keys,
      ...listBlocks(editor.content!).map(({ block }) => block.id),
    ]);
    editor.changeRecord<IPortalSection>('sections', (record) => ({
      ...record,
      [key]: { title: '', copy: '', action: { label: '', href: '' } },
    }));
    editor.openItem(key);
  };

  return (
    <ListEditor<IRow>
      id="portal-dialogs"
      heading="Diálogos"
      hideHeading
      items={rows}
      max={PORTAL_LIST_MAX.sections}
      noun={{ one: 'diálogo', many: 'diálogos' }}
      addLabel="Adicionar diálogo"
      openIds={editor.openIds}
      onToggle={editor.toggleItem}
      itemTitle={(row) => row.section.title}
      itemSubtitle={(row) => `Identificador: ${row.id}`}
      errorCount={errorCount}
      onAdd={add}
      onMove={(index, delta) =>
        editor.changeRecord<IPortalSection>('sections', (record) =>
          moveEntry(record, keyOf(index), delta)
        )
      }
      removeNote={(row) => {
        const used = editor.content!.nav.filter(
          (item) => item.section === row.id
        ).length;
        return used > 0
          ? `${used === 1 ? '1 item do menu abre' : `${used} itens do menu abrem`} este diálogo e ${used === 1 ? 'ficará' : 'ficarão'} sem destino.`
          : null;
      }}
      onRemove={(index) => {
        editor.changeRecord<IPortalSection>('sections', (record) =>
          Object.fromEntries(
            Object.entries(record).filter(([key]) => key !== keyOf(index))
          )
        );
      }}
      renderBody={(row) => {
        const base = `sections.${row.id}`;
        // A key outside the pattern cannot be part of a field path.
        const safe = SECTION_KEY.test(row.id);
        return (
          <div className={handles.portalEditorGrid}>
            <KeyField
              key={row.id}
              editor={editor}
              dialogKey={row.id}
              taken={keys}
            />
            {safe ? (
              <>
                {f.text(`${base}.title`, 'Título', PORTAL_TEXT.title)}
                {f.full(
                  f.text(`${base}.copy`, 'Texto', PORTAL_TEXT.copy, {
                    multiline: true,
                  })
                )}
                {f.text(
                  `${base}.action.label`,
                  'Texto do botão',
                  PORTAL_TEXT.label
                )}
                {f.link(`${base}.action.href`, 'Link do botão')}
              </>
            ) : (
              <p className={handles.portalEditorFuture}>
                Corrija o identificador para editar este diálogo.
              </p>
            )}
          </div>
        );
      }}
    />
  );
};

export default DialogosFields;
