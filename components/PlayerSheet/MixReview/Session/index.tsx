'use client';

import { useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { IRaceCatalogEntry } from '@/db/races/race.d';
import type { TBuilderPart } from '@/lib/hybrid/builder';
import { matrixKey } from '@/lib/hybrid/matrix';
import CatalogLayer from '../../CatalogLayer';
import HybridBuilder from '../../CreationView/HybridBuilder';
import { sameChoice } from '../../sameChoice';
import MixReviewHandles from '../handles';
import Shell from '../Shell';
import Tray from '../Tray';
import Wait from '../Wait';
import { useReviewSession } from './useReviewSession';

interface IProps {
  catalog: IRaceCatalogEntry[];
  mixed: IRaceCatalogEntry;
  initialPart?: TBuilderPart;
  onClose: () => void;
}

/** The builder over a local draft; "Aplicar" hands it to the sheet's. */
const Session = ({ catalog, mixed, initialPart, onClose }: IProps) => {
  const handles = useCssHandles(MixReviewHandles);
  const session = useReviewSession(catalog, mixed, onClose);
  const [part, setPart] = useState<TBuilderPart>(initialPart ?? 'origens');
  const { draft, seed, changed, reading } = session;

  // An option belongs to the part where its trait is: granted or bought.
  const granted = new Set(
    [...(draft.staffTraits ?? []), ...(seed.choice.staffTraits ?? [])].map(
      matrixKey
    )
  );
  const options = (choice: typeof draft, ofGrants: boolean) =>
    choice.traitOptions?.filter(
      (o) => granted.has(matrixKey(o.ref)) === ofGrants
    );

  const bloodKeys = (choice: typeof draft) => ({
    origins: {
      parents: choice.parents,
      parentChoices: choice.parentChoices,
    },
    blood: { dominantParent: choice.dominantParent },
    heritage: {
      hybridTraits: choice.hybridTraits,
      traitOptions: options(choice, false),
    },
    grants: {
      staffTraits: choice.staffTraits,
      traitOptions: options(choice, true),
    },
  });
  const now = bloodKeys(draft);
  const was = bloodKeys(seed.choice);

  return (
    <>
      <Shell
        onBack={() => {
          // One Escape, one layer: the codex being read closes first.
          if (reading) session.stopReading();
          else if (session.leaving) session.stay();
          else session.leave();
        }}
      >
        <HybridBuilder
          key={session.turn}
          adapter={session.adapter}
          part={part}
          onPart={setPart}
          review={{
            changed: {
              origens: !sameChoice(now.origins, was.origins),
              sangue: !sameChoice(now.blood, was.blood),
              heranca: !sameChoice(now.heritage, was.heritage),
              concessoes:
                session.speedChanged || !sameChoice(now.grants, was.grants),
            },
            originsNote: seed.from && draft.parents?.[0] === seed.from.slug && (
              <p className={handles.mixRevNote}>
                A raça de hoje, <b>{seed.from.name}</b>, entrou como primeira
                origem. Dá para trocar.
              </p>
            ),
            wait: (builder) => (
              <Wait
                failed={builder.failed}
                onRetry={builder.retry}
                onBack={onClose}
              />
            ),
            summaryExtra: (builder) => {
              const { diff } = session.review(builder);
              if (!diff || diff.hand.length === 0) return null;
              return (
                <div className={handles.mixRevHand}>
                  <p>
                    <b>Para ajustar à mão.</b> Uma ficha já enviada não refaz
                    estes campos.
                  </p>
                  <ul>
                    {diff.hand.map((line) => (
                      <li key={line.label}>
                        <b>{line.label}:</b> {line.text}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            },
            tray: (builder) => {
              const { diff, ready, after } = session.review(builder);
              const pending = builder.notes.map((n) => n.text);
              return (
                <Tray
                  before={session.before}
                  after={after}
                  changed={changed}
                  diff={diff}
                  pending={pending}
                  busy={!!builder.pendingOrigin}
                  ready={ready}
                  invalidSpeed={builder.speedInvalid.length > 0}
                  failed={session.failed}
                  onRetry={session.retry}
                  leaving={!!session.leaving}
                  onUndo={session.undo}
                  onApply={() => diff && session.apply(diff)}
                  onStay={session.stay}
                  onDiscard={session.discard}
                />
              );
            },
          }}
        />
      </Shell>
      {reading && (
        <CatalogLayer
          request={{ kind: 'race', creation: true, read: reading }}
          onClose={session.stopReading}
        />
      )}
    </>
  );
};

export default Session;
