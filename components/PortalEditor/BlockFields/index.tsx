'use client';

import type { PortalEditorApi } from '../usePortalEditor';
import { locate } from '../rows';
import AventurasFields from '../AventurasFields';
import EventosFields from '../EventosFields';
import GuiaFields from '../GuiaFields';
import MapaFields from '../MapaFields';
import NoticiasFields from '../NoticiasFields';
import PersonagensFields from '../PersonagensFields';
import PostagensFields from '../PostagensFields';
import RegioesFields from '../RegioesFields';

interface IProps {
  editor: PortalEditorApi;
  blockId: string;
}

/** The whole form of a block, by type (what the drawer hosts). */
const BlockFields = ({ editor, blockId }: IProps) => {
  const content = editor.content!;
  const at = locate(content.rows, blockId);
  const block = at ? content.rows[at.row].blocks[at.side] : null;
  if (!at || !block) return null;
  const base = `rows.${at.row}.blocks.${at.side}`;

  switch (block.type) {
    case 'steps':
      return <GuiaFields editor={editor} base={base} />;
    case 'regions':
      return <RegioesFields editor={editor} base={base} />;
    case 'quests':
      return <AventurasFields editor={editor} base={base} />;
    case 'news':
      return <NoticiasFields editor={editor} base={base} />;
    case 'characters':
      return <PersonagensFields editor={editor} base={base} />;
    case 'events':
      return <EventosFields editor={editor} base={base} />;
    case 'topics':
      return <PostagensFields editor={editor} base={base} />;
    case 'map':
      return <MapaFields editor={editor} base={base} />;
  }
};

export default BlockFields;
