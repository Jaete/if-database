'use client';

import type { PortalFeedKey, PortalShortcut } from '@/db/portal/portal';
import {
  PORTAL_FEEDS,
  PORTAL_FEED_LIMITS,
  isPortalFeedKey,
} from '@/lib/portalFeeds';
import { PORTAL_ONLINE, PORTAL_SPOTLIGHT } from '@/lib/portalLimits';
import { spotlightHomeLimit } from '@/lib/portalFeedApply';
import { clampNumber } from '@/lib/formSchema/eval';
import type { IWidgetProps } from '../SchemaForm/registry';
import FeedArts from './FeedArts';
import FeedShortcuts from './FeedShortcuts';
import ForumPreview from './ForumPreview';
import ReadOnlyField from '../ReadOnlyField';
import StepperField from '../StepperField';
import { locate } from './rows';
import { FEED_OF, isFeedBlock, quantityNote } from './feedSource';
import type { IBlockHost } from './blockHost';

// What each feed gives, in the words of the panel.
const FEED_TEXT: Record<PortalFeedKey, string> = {
  recentes:
    'Os 20 tópicos com mensagem mais recente, de todas as áreas públicas, do mais novo para o mais antigo.',
  noticias: 'Os tópicos da área Notícias, do mais novo para o mais antigo.',
};

const hostOf = (props: IWidgetProps) => props.host as IBlockHost;

/** True when the block of the host sits in a pair row (half width). */
const inPairRow = (props: IWidgetProps): boolean => {
  const { editor, block } = hostOf(props);
  const at = editor.content ? locate(editor.content.rows, block.id) : null;
  return at !== null && editor.content!.rows[at.row].kind === 'pair';
};

const feedOf = (props: IWidgetProps): PortalFeedKey => {
  const { block } = hostOf(props);
  const stored = props.data.feed;
  if (isPortalFeedKey(stored)) return stored;
  return isFeedBlock(block) ? FEED_OF[block.type] : 'recentes';
};

/** "Fonte": the feed the block follows, read-only. */
export const FeedSourceWidget = (props: IWidgetProps) => {
  const feed = feedOf(props);
  return (
    <ReadOnlyField
      id={props.id}
      label={props.label}
      value={PORTAL_FEEDS[feed].label}
      hint={FEED_TEXT[feed]}
    />
  );
};

/**
 * What the home shows for this block: the same count the home uses (the pair
 * count when the block shares its row), so the panel names the real number.
 */
const homeCountOf = (props: IWidgetProps): number => {
  const limit =
    typeof props.data.limit === 'number'
      ? props.data.limit
      : PORTAL_FEED_LIMITS.limit.default;
  if (hostOf(props).block.type !== 'spotlight') return limit;
  return spotlightHomeLimit(
    {
      limit,
      pairLimit:
        typeof props.data.pairLimit === 'number'
          ? props.data.pairLimit
          : undefined,
    },
    inPairRow(props)
  );
};

/** "Quantidade": 1 to 20 topics, and how many of them the home shows. */
export const FeedLimitWidget = (props: IWidgetProps) => {
  const { minimum = 1, maximum = 20 } = props.field.schema;
  const current =
    typeof props.value === 'number'
      ? props.value
      : PORTAL_FEED_LIMITS.limit.default;
  const limit = clampNumber(props.field.schema, current);
  return (
    <StepperField
      id={props.id}
      label={props.label}
      min={minimum}
      max={maximum}
      value={limit}
      hint={`De ${minimum} a ${maximum}. ${quantityNote(homeCountOf(props))}`}
      onChange={props.onChange}
      error={props.error}
    />
  );
};

/**
 * "Quantidade em linha dupla" (Mesa da trama): only drawn while the block
 * shares its row; alone on the row the home uses "Quantidade".
 */
export const SpotlightPairLimitWidget = (props: IWidgetProps) => {
  if (!inPairRow(props)) return null;
  const { minimum = 1, maximum = 20 } = props.field.schema;
  const current =
    typeof props.value === 'number'
      ? props.value
      : PORTAL_SPOTLIGHT.pairDefault;
  const limit = clampNumber(props.field.schema, current);
  return (
    <StepperField
      id={props.id}
      label={props.label}
      min={minimum}
      max={maximum}
      value={limit}
      hint={`De ${minimum} a ${maximum}. Vale enquanto o bloco divide a linha com outro.`}
      onChange={props.onChange}
      error={props.error}
    />
  );
};

/**
 * "Nomes em Online agora": 1 to 50, only for the list of names. Off with
 * "Mostrar online agora": the number stays stored, the control just rests.
 */
export const OnlineLimitWidget = (props: IWidgetProps) => {
  const { min: minimum, max: maximum } = PORTAL_ONLINE.limit;
  const show = props.data.show as { now?: unknown } | undefined;
  const current =
    typeof props.value === 'number' ? props.value : PORTAL_ONLINE.limit.default;
  return (
    <StepperField
      id={props.id}
      label={props.label}
      min={minimum}
      max={maximum}
      value={clampNumber(props.field.schema, current)}
      disabled={show?.now !== true}
      hint={`De ${minimum} a ${maximum}. Vale só para “Online agora”; quem passar do limite vira “e mais N”.`}
      onChange={props.onChange}
      error={props.error}
    />
  );
};

/** "Agora no fórum": the live list; only the hidden topic ids are stored. */
export const ForumPreviewWidget = (props: IWidgetProps) => {
  const { editor, block } = hostOf(props);
  const feed = feedOf(props);
  const exclude = Array.isArray(props.value)
    ? (props.value as number[]).filter((id) => typeof id === 'number')
    : [];
  return (
    <ForumPreview
      key={feed}
      id={props.id}
      label={props.label}
      feed={feed}
      block={block}
      content={editor.content!}
      exclude={exclude}
      homeCount={homeCountOf(props)}
      onChange={props.onChange}
      error={props.error}
    />
  );
};

/** "Artes": up to six images, folded. */
export const FeedArtsWidget = (props: IWidgetProps) => (
  <FeedArts
    id={props.id}
    value={Array.isArray(props.value) ? (props.value as string[]) : []}
    max={props.field.schema.maxItems ?? PORTAL_FEED_LIMITS.images.max}
    onChange={props.onChange}
    error={props.error}
    errorAt={(index) => props.errorOf(`${props.path}.${index}`)}
  />
);

/** "Atalhos": two switches and the preview of the buttons. */
export const ShortcutsWidget = (props: IWidgetProps) => (
  <FeedShortcuts
    id={props.id}
    label={props.label}
    hint={props.field.schema.description}
    value={Array.isArray(props.value) ? (props.value as PortalShortcut[]) : []}
    // Off = the key goes away, as in a block that never had shortcuts.
    onChange={(next) => props.onChange(next.length > 0 ? next : undefined)}
  />
);

export const FEED_WIDGETS = {
  'feed-source': FeedSourceWidget,
  'feed-limit': FeedLimitWidget,
  'spotlight-pair-limit': SpotlightPairLimitWidget,
  'forum-preview': ForumPreviewWidget,
  'online-limit': OnlineLimitWidget,
  'feed-arts': FeedArtsWidget,
  shortcuts: ShortcutsWidget,
};
