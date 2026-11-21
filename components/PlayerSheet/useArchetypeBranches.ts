'use client';

import type { IArchetypeBranch } from '@/db/citizens/citizen.d';
import { useEditing } from './EditingContext';

const PATH = 'archetypeOrTalent';

type Use = IArchetypeBranch['use'];

/** a decidir -> talento -> arquétipo -> a decidir. */
const nextUse = (use: Use | undefined): Use | undefined =>
  use === undefined ? 'talent' : use === 'talent' ? 'archetype' : undefined;

/**
 * O ramo gravado em cada vaga "Habilidade de Arquétipo ou Talento".
 *
 * Sem registro o nível está "a decidir": não abre vaga de arquétipo nem de
 * talento. Só a staff, em edição, muda o registro.
 */
export const useArchetypeBranches = () => {
  const { objects, setField } = useEditing();
  const branches = objects<IArchetypeBranch>(PATH).filter(
    (b) => b && Number.isFinite(b.level)
  );

  const branchAt = (level: number): Use | undefined =>
    branches.find((b) => b.level === level)?.use;

  const set = (level: number, use: Use | undefined) =>
    setField(
      PATH,
      [
        ...branches.filter((b) => b.level !== level),
        ...(use ? [{ level, use }] : []),
      ].sort((a, b) => a.level - b.level)
    );

  /** Passa o nível para o próximo estado do ciclo. */
  const cycle = (level: number) => set(level, nextUse(branchAt(level)));

  return { branches, branchAt, set, cycle };
};

/** Como o estado do ramo aparece escrito. */
export const branchUseLabel = (use: Use | undefined) =>
  use === 'archetype'
    ? 'arquétipo'
    : use === 'talent'
      ? 'talento'
      : 'a decidir';
