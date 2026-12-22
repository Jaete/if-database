'use client';

import type { IReviewGroup } from '@/lib/raceDoc/review';
import { useCssHandles } from '@/hooks/useCssHandles';
import { LockIcon } from '../../../Icons';
import RaceDocReviewIndexHandles from './handles';

interface IProps {
  groups: IReviewGroup[];
  activeId?: string;
  onJump: (groupId: string) => void;
}

const count = (group: IReviewGroup, state: string) =>
  group.items.filter((i) => i.state === state).length;

/** Fixed list of the groups, with what changes in each and where it blocks. */
const Index = ({ groups, activeId, onJump }: IProps) => {
  const handles = useCssHandles(RaceDocReviewIndexHandles);
  return (
    <nav aria-label="Grupos da revisão">
      <ul className={handles.raceDocRvIdx}>
        {groups.map((group) => {
          const fresh = count(group, 'new');
          const changed = count(group, 'changed');
          const removed = count(group, 'removed');
          const same = count(group, 'same');
          const blocked = group.items.some((i) => i.blocking);
          return (
            <li key={group.id}>
              <button
                type="button"
                className={handles.raceDocRvIdxBtn}
                aria-current={group.id === activeId ? 'true' : undefined}
                onClick={() => onJump(group.id)}
              >
                <span className={handles.raceDocRvIdxName}>
                  {group.label}
                  {blocked && (
                    <>
                      <LockIcon aria-hidden="true" />
                      <span className={handles.raceDocSr}>
                        {' '}
                        (tem item bloqueado)
                      </span>
                    </>
                  )}
                </span>
                <span className={handles.raceDocRvIdxCnt}>
                  {fresh > 0 && (
                    <span data-state="new">
                      <span aria-hidden="true">+</span>
                      {fresh}
                      <span className={handles.raceDocSr}> novos</span>
                    </span>
                  )}
                  {changed > 0 && (
                    <span data-state="changed">
                      <span aria-hidden="true">~</span>
                      {changed}
                      <span className={handles.raceDocSr}> alterados</span>
                    </span>
                  )}
                  {removed > 0 && (
                    <span data-state="removed">
                      <span aria-hidden="true">−</span>
                      {removed}
                      <span className={handles.raceDocSr}> removidos</span>
                    </span>
                  )}
                  {fresh + changed + removed === 0 && (
                    <span data-state="same">sem mudança</span>
                  )}
                  {same > 0 && fresh + changed + removed > 0 && (
                    <span data-state="same">
                      <span aria-hidden="true">=</span>
                      {same}
                      <span className={handles.raceDocSr}> iguais</span>
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
};

export default Index;
