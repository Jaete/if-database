'use client';

import { Fragment } from 'react';
import { classSlug } from '@/db/l10n/classes';
import { DEITY_ROSTER } from '@/lib/pantheon/roster';
import type { TTextLink } from '../GameText/textLink';

const slugByName = new Map(
  DEITY_ROSTER.flatMap((group) => group.deities).map((deity) => [
    deity.name,
    classSlug(deity.name.replace(/['’]/g, '')),
  ])
);

// A deity by name, or the words the class uses for "the one you follow".
const MENTION = new RegExp(
  `(?<![\\p{L}])(${[
    ...slugByName.keys(),
    '[Oo]rde(?:m|ns) [Dd]eíficas?',
    '[Dd]ivindades?',
    '[Dd]eidades?',
  ].join('|')})(?![\\p{L}])`,
  'u'
);

/**
 * Links every mention of a deity in a text. A name opens that deity; the
 * generic words open the index (an empty slug).
 */
export const deityLink =
  (open: (slug: string) => void, className: string): TTextLink =>
  (text, rest) =>
    text.split(MENTION).map((part, i) =>
      i % 2 ? (
        <button
          key={i}
          type="button"
          className={className}
          aria-haspopup="dialog"
          onClick={() => open(slugByName.get(part) ?? '')}
        >
          {part}
        </button>
      ) : (
        <Fragment key={i}>{rest(part)}</Fragment>
      )
    );
