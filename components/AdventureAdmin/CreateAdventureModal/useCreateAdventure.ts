'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AdventureApiError,
  adventureHref,
  createAdventure,
  fetchTopicPreview,
  parseTopicInput,
  type INarratorOption,
  type ITopicPreview,
} from '@/lib/adventureAdminClient';

const PREVIEW_DEBOUNCE_MS = 400;

type ExistingAdventure = NonNullable<ITopicPreview['existingAdventure']>;

/** What the forum (and the app) say about the typed topic. */
export type TopicState =
  | { id: number; kind: 'found'; title: string | null }
  | { id: number; kind: 'missing' }
  | { id: number; kind: 'duplicate'; existing: ExistingAdventure }
  // The forum could not be asked (down, private topic): creating still works.
  | { id: number; kind: 'unreadable' };

const toState = (preview: ITopicPreview): TopicState => {
  if (preview.existingAdventure) {
    return {
      id: preview.forumTopicId,
      kind: 'duplicate',
      existing: preview.existingAdventure,
    };
  }
  return preview.exists
    ? { id: preview.forumTopicId, kind: 'found', title: preview.title }
    : { id: preview.forumTopicId, kind: 'missing' };
};

const isExisting = (value: unknown): value is ExistingAdventure =>
  !!value &&
  typeof value === 'object' &&
  typeof (value as ExistingAdventure).forumTopicId === 'number';

interface IOptions {
  narrators: INarratorOption[];
}

// The narrator starts empty on purpose: the admin rarely narrates what they
// create, and a silent default would be saved by mistake.
export const useCreateAdventure = ({ narrators }: IOptions) => {
  const router = useRouter();
  const [topic, setTopic] = useState('');
  const [title, setTitle] = useState('');
  const [narrator, setNarrator] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [state, setState] = useState<TopicState | null>(null);

  const parsed = parseTopicInput(topic);
  const topicId = parsed.kind === 'id' ? parsed.id : null;
  const current = state && state.id === topicId ? state : null;
  const checking = topicId !== null && current === null;

  // Asks the forum for the title once the typing settles.
  useEffect(() => {
    if (topicId === null) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetchTopicPreview(topicId, controller.signal)
        .then((preview) => setState(toState(preview)))
        .catch(() => {
          if (!controller.signal.aborted) {
            setState({ id: topicId, kind: 'unreadable' });
          }
        });
    }, PREVIEW_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [topicId]);

  const topicError =
    parsed.kind === 'error'
      ? parsed.message
      : parsed.kind === 'empty' && submitted
        ? 'Informe o tópico.'
        : null;
  const narratorError = submitted && narrator === null;
  const blocked =
    topicError !== null ||
    current?.kind === 'duplicate' ||
    current?.kind === 'missing';

  const changeTopic = (value: string) => {
    setTopic(value);
    setServerError(null);
  };

  const submit = async () => {
    if (submitting) return;
    setSubmitted(true);
    setServerError(null);
    if (topicId === null || narrator === null || blocked) return;
    setSubmitting(true);
    try {
      const created = await createAdventure({
        topic: topicId,
        narratorForumUserId: narrator,
        ...(title.trim() ? { title: title.trim() } : {}),
      });
      // Stays "submitting" while the route changes: no second click can create
      // it again.
      router.push(`${adventureHref(created)}?criada=1`);
    } catch (error) {
      setSubmitting(false);
      if (error instanceof AdventureApiError) {
        if (error.status === 409 && isExisting(error.data.existing)) {
          setState({
            id: topicId,
            kind: 'duplicate',
            existing: error.data.existing,
          });
          return;
        }
        setServerError(error.message);
        return;
      }
      setServerError(
        'Sem resposta do servidor. Nada foi criado; tente de novo.'
      );
    }
  };

  return {
    narrators,
    topic,
    title,
    narrator,
    parsed,
    topicId,
    current,
    checking,
    topicError,
    narratorError,
    blocked,
    submitting,
    serverError,
    changeTopic,
    setTitle,
    setNarrator,
    submit,
  };
};
