'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { TCardArtMap } from '@/lib/cardArt';
import { CARDS, DECK } from '@/lib/cardGame/cards/placeholder';
import { ownedCopies } from '@/lib/cardGame/deck/collection';
import { diffDecks } from '@/lib/cardGame/deck/editor';
import { DECK_RULES } from '@/lib/cardGame/deck/rules';
import {
  drawTestHand,
  stuckChance,
  tallyDeck,
} from '@/lib/cardGame/deck/stats';
import { copiesOf, deckSizeOf } from '@/lib/cardGame/deck/validate';
import { setNavigationGuard } from '@/lib/navigationGuard';
import type { ICardDef } from '@/lib/cardGame/types';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { TDeckHandle } from '@/hooks/useDeck';
import { BlotIcon, CardBackIcon } from '../../Icons';
import GameCard from '../../GameCard';
import type { TPoint } from '../layout';
import { newSeed } from '../useCardGame';
import { useBinder } from './useBinder';
import { useCardPointer, type TCardSource } from './useCardPointer';
import Abacus from './Abacus';
import Binder from './Binder';
import DeckBox, { type IFresh } from './DeckBox';
import PaperDialog, { type IDialogAction } from './PaperDialog';
import Scale from './Scale';
import TestHand from './TestHand';
import Toolbar from './Toolbar';
import DeckBuilderHandles from './handles';
import '@/styles/components/deckBuilder.scss';

const TOAST_MS = 2600;
const NOTICE_MS = 8000;

type TDialog =
  | { kind: 'hand'; seed: number }
  | { kind: 'house' | 'empty' | 'account' }
  /** `go` is where the player was headed. */
  | { kind: 'leave'; go: () => void };

interface IFlight {
  nonce: number;
  cardId: string;
  from: TPoint;
}

interface IProps {
  deck: TDeckHandle;
  art: TCardArtMap;
  /** cardId -> monster family. */
  families: Record<string, string>;
  toStage: (clientX: number, clientY: number) => TPoint;
  onBack: () => void;
}

const DeckBuilder = ({ deck, art, families, toStage, onBack }: IProps) => {
  const handles = useCssHandles(DeckBuilderHandles);
  const binder = useBinder(deck.deck, deck.collection, families);
  const [dialog, setDialog] = useState<TDialog | null>(null);
  const [toast, setToast] = useState({ text: '', on: false });
  const [fresh, setFresh] = useState<IFresh | null>(null);
  const [flight, setFlight] = useState<IFlight | null>(null);
  const [stamp, setStamp] = useState(0);
  const nonce = useRef(0);
  const toastTimer = useRef(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);

  const size = deckSizeOf(deck.deck);
  const tally = tallyDeck(deck.deck, CARDS);
  const playable = deck.validation.playable;
  const canDeal = size >= DECK_RULES.handSize;

  const say = useCallback((text: string, ms = TOAST_MS) => {
    window.clearTimeout(toastTimer.current);
    setToast({ text, on: true });
    toastTimer.current = window.setTimeout(
      () => setToast({ text, on: false }),
      ms
    );
  }, []);

  const add = (cardId: string, from?: Element) => {
    const result = deck.add(cardId);
    if (!result.ok) return say(result.error);
    nonce.current += 1;
    setFresh({ cardId, nonce: nonce.current });
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!from || still.matches) return;
    const rect = from.getBoundingClientRect();
    setFlight({
      nonce: nonce.current,
      cardId,
      from: toStage(rect.left, rect.top),
    });
  };

  const remove = (cardId: string) => {
    if (!copiesOf(deck.deck, cardId)) return;
    setFresh(null);
    deck.remove(cardId);
  };

  const { ghostRef, handlers, dragged, over, zoom, hideZoom } = useCardPointer({
    toStage,
    canDrag: (cardId) => ownedCopies(deck.collection, CARDS, cardId) > 0,
    onDrop: (cardId, from: TCardSource) =>
      from === 'binder' ? add(cardId) : remove(cardId),
  });

  const open = (next: TDialog) => {
    returnTo.current = document.activeElement as HTMLElement | null;
    hideZoom();
    setDialog(next);
  };

  const close = () => {
    setDialog(null);
    // After the scene stops being inert.
    window.setTimeout(() => {
      if (returnTo.current?.isConnected) returnTo.current.focus();
    });
  };

  const undo = () => {
    if (!deck.canUndo) return;
    setFresh(null);
    deck.undo();
  };

  const save = async () => {
    const result = await deck.save();
    if (!result.ok) {
      if (result.otherAccount) open({ kind: 'account' });
      else say(result.error);
      return false;
    }
    setStamp((value) => value + 1);
    say(
      playable
        ? 'Baralho selado. É com ele que você senta à mesa.'
        : `Rascunho guardado. Para jogar, feche a caixa com ${DECK_RULES.size} cartas.`
    );
    return true;
  };

  const see = (card: ICardDef) => {
    binder.clear();
    binder.change({ query: card.name });
  };

  const back = () =>
    deck.dirty ? open({ kind: 'leave', go: onBack }) : onBack();

  const house = () => {
    const delta = diffDecks(deck.deck, DECK);
    if (delta.added + delta.removed) open({ kind: 'house' });
    else say('A caixa já está com o baralho da casa.');
  };

  const empty = () =>
    size ? open({ kind: 'empty' }) : say('A caixa já está vazia.');

  useEffect(() => {
    backRef.current?.focus({ preventScroll: true });
    return () => window.clearTimeout(toastTimer.current);
  }, []);

  useEffect(() => {
    if (!deck.dropped) return;
    // Deferred, so the live region exists before its text arrives.
    const timer = window.setTimeout(() =>
      say(
        deck.dropped === 1
          ? '1 carta do baralho guardado não está mais disponível e ficou fora da caixa.'
          : `${deck.dropped} cartas do baralho guardado não estão mais disponíveis e ficaram fora da caixa.`,
        NOTICE_MS
      )
    );
    return () => window.clearTimeout(timer);
  }, [deck.dropped, say]);

  // Unsaved changes: ask before the page or the screen is left.
  useEffect(() => {
    if (!deck.dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    const release = setNavigationGuard((go) => {
      // The link that was clicked closes with the menu.
      returnTo.current = backRef.current;
      setDialog({ kind: 'leave', go });
    });
    return () => {
      window.removeEventListener('beforeunload', warn);
      release();
    };
  }, [deck.dirty]);

  // Binder keys: arrows turn the page, "/" searches, Ctrl+Z undoes.
  const onKey = useRef<(event: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    onKey.current = (event) => {
      const target = event.target as HTMLElement;
      if (dialog || event.defaultPrevented) return;
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName)) return;
      const command = event.ctrlKey || event.metaKey;
      if (command && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        undo();
      } else if (command || event.altKey) {
        return;
      } else if (event.key === 'ArrowRight') {
        binder.turn(1);
      } else if (event.key === 'ArrowLeft') {
        binder.turn(-1);
      } else if (event.key === '/') {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => onKey.current(event);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);

  const sealLabel = () => {
    if (deck.dirty) return playable ? 'Selar baralho' : 'Guardar rascunho';
    return deck.savedValidation.playable ? 'Selado' : 'Rascunho guardado';
  };

  const renderDialog = () => {
    if (!dialog) return null;
    if (dialog.kind === 'hand') {
      const hand = drawTestHand(deck.deck, CARDS, dialog.seed);
      if (!hand) return null;
      return (
        <PaperDialog
          label="Mão de teste"
          variant="bare"
          onClose={close}
          actions={[
            {
              label: 'Puxar outra',
              stay: true,
              run: () => setDialog({ kind: 'hand', seed: newSeed() }),
            },
            { label: 'Devolver à caixa' },
          ]}
        >
          <TestHand
            hand={hand}
            chance={stuckChance(tally) ?? 0}
            seed={dialog.seed}
            art={art}
            families={families}
          />
        </PaperDialog>
      );
    }

    let title = 'Trocar pelo baralho da casa?';
    let text = `As cartas da caixa voltam para o fichário e entram as ${DECK_RULES.size} do taverneiro. Só vale depois de selar.`;
    let actions: IDialogAction[] = [
      {
        label: 'Trocar as cartas',
        run: () => {
          deck.replace(DECK);
          say('Baralho da casa na caixa. Falta selar.');
        },
      },
      { label: 'Deixar como está', quiet: true },
    ];
    if (dialog.kind === 'empty') {
      title = 'Esvaziar a caixa?';
      text = 'Todas as cartas voltam para o fichário. Dá para desfazer.';
      actions = [
        { label: 'Esvaziar', run: () => deck.replace([]) },
        { label: 'Deixar como está', quiet: true },
      ];
    }
    if (dialog.kind === 'account') {
      title = 'Outra conta entrou';
      text =
        'A conta mudou em outra aba, então este baralho não foi guardado. Abra o baralho da conta atual para continuar.';
      actions = [
        { label: 'Abrir o baralho desta conta', run: deck.reload },
        { label: 'Continuar olhando', quiet: true },
      ];
    }
    if (dialog.kind === 'leave') {
      const { go } = dialog;
      const { added, removed } = deck.diff;
      title = 'A cera ainda está mole';
      text = `Você mexeu na caixa e não guardou: ${added} ${
        added === 1 ? 'carta entrou' : 'cartas entraram'
      } e ${removed} ${removed === 1 ? 'saiu' : 'saíram'}.${
        playable
          ? ''
          : ` O baralho está com ${size} de ${DECK_RULES.size}, então fica como rascunho.`
      }`;
      actions = [
        {
          label: playable ? 'Selar e sair' : 'Guardar rascunho e sair',
          run: async () => {
            if (await save()) go();
          },
        },
        {
          label: 'Sair sem guardar',
          run: () => {
            deck.discard();
            go();
          },
        },
        { label: 'Continuar montando', quiet: true },
      ];
    }

    return (
      <PaperDialog
        label={title}
        variant="sheet"
        title={title}
        actions={actions}
        onClose={close}
      >
        <p>{text}</p>
      </PaperDialog>
    );
  };

  const zoomed = zoom && CARDS[zoom.cardId];
  const zoomOwned = zoomed ? ownedCopies(deck.collection, CARDS, zoomed.id) : 0;

  return (
    <section
      className={handles.deckBuilder}
      aria-label="Montar o baralho"
      {...handlers}
      onContextMenu={(event) => {
        const card = (event.target as HTMLElement).closest<HTMLElement>(
          '[data-deck-card]'
        );
        if (!card?.dataset.deckCard) return;
        event.preventDefault();
        hideZoom();
        remove(card.dataset.deckCard);
      }}
    >
      <div className={handles.deckBuilderLight} aria-hidden="true" />
      <div className={handles.deckBuilderScene} inert={!!dialog}>
        <Toolbar
          filter={binder.filter}
          onChange={binder.change}
          searchRef={searchRef}
        />
        <Binder
          binder={binder}
          art={art}
          families={families}
          deck={deck.deck}
          collection={deck.collection}
          onAdd={add}
          onRemove={remove}
        />
        <DeckBox
          deck={deck.deck}
          collection={deck.collection}
          over={over}
          fresh={fresh}
          onAdd={add}
          onRemove={remove}
          onSee={see}
        />

        <button
          ref={backRef}
          type="button"
          className={handles.deckBuilderBack}
          onClick={back}
        >
          Voltar para a mesa
        </button>
        <Scale tally={tally} />
        <Abacus
          curve={tally.curve}
          cost={binder.filter.cost}
          onPick={(cost) => binder.change({ cost })}
        />
        <button
          type="button"
          className={handles.deckBuilderDeal}
          aria-disabled={!canDeal}
          onClick={() => {
            if (canDeal) open({ kind: 'hand', seed: newSeed() });
            else say(`Ponha ao menos ${DECK_RULES.handSize} cartas na caixa.`);
          }}
        >
          <CardBackIcon className={handles.deckBuilderDealBack} />
          <CardBackIcon className={handles.deckBuilderDealBack} />
          <span className={handles.deckBuilderDealLabel}>Testar uma mão</span>
        </button>
        <button
          type="button"
          // Alternating names replay the hit without remounting the button.
          className={`${handles.deckBuilderSeal}${
            stamp
              ? ` ${handles.deckBuilderSeal}--${stamp % 2 ? 'hit' : 'rehit'}`
              : ''
          }`}
          aria-disabled={!deck.dirty || deck.saving}
          aria-label={
            deck.dirty
              ? `${sealLabel()}: ${deck.diff.added} a mais, ${deck.diff.removed} a menos que o guardado`
              : `${sealLabel()}. Nada para guardar`
          }
          onClick={() => {
            if (deck.dirty && !deck.saving) void save();
          }}
        >
          <BlotIcon className={handles.deckBuilderSealArt} />
          {sealLabel()}
        </button>
        <div className={handles.deckBuilderTools}>
          <button
            type="button"
            className={handles.deckBuilderTool}
            aria-disabled={!deck.canUndo}
            title={
              deck.dirty
                ? `Mudanças ainda não guardadas: ${deck.diff.added} para dentro, ${deck.diff.removed} para fora`
                : undefined
            }
            onClick={undo}
          >
            Desfazer
          </button>
          <button
            type="button"
            className={handles.deckBuilderTool}
            onClick={house}
          >
            Baralho da casa
          </button>
          <button
            type="button"
            className={handles.deckBuilderTool}
            onClick={empty}
          >
            Esvaziar
          </button>
        </div>
      </div>

      {zoom && zoomed && (
        <div
          className={handles.deckBuilderZoom}
          style={{ left: zoom.left, top: zoom.top }}
          aria-hidden="true"
        >
          <GameCard card={zoomed} artMap={art} family={families[zoomed.id]} />
          <p className={handles.deckBuilderZoomNote}>
            {zoomed.type === 'resource' && 'Sem limite de cópias.'}
            {zoomed.type !== 'resource' &&
              (zoomOwned
                ? `Você tem ${zoomOwned}. No baralho: ${copiesOf(deck.deck, zoomed.id)}.`
                : 'Ainda não está na sua coleção.')}
          </p>
        </div>
      )}
      {dragged && (
        <div
          ref={ghostRef}
          className={handles.deckBuilderGhost}
          aria-hidden="true"
        >
          <GameCard card={CARDS[dragged]} artMap={art} variant="mini" />
        </div>
      )}
      {flight && (
        <div
          key={flight.nonce}
          className={handles.deckBuilderFlight}
          style={
            {
              '--from-x': `${flight.from[0]}px`,
              '--from-y': `${flight.from[1]}px`,
            } as CSSProperties
          }
          aria-hidden="true"
          onAnimationEnd={() => setFlight(null)}
        >
          <GameCard card={CARDS[flight.cardId]} artMap={art} variant="mini" />
        </div>
      )}
      {renderDialog()}
      <p
        className={`${handles.deckBuilderToast}${
          toast.on ? ` ${handles.deckBuilderToast}--on` : ''
        }`}
        role="status"
      >
        {toast.text}
      </p>
    </section>
  );
};

export default DeckBuilder;
