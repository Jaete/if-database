/**
 * One door for both sheets: "Categoria de cadastro" says which reader takes the
 * document. Without it, or for a summon only, the summon reader.
 */
import { fold } from '../raceDoc/text';
import { parseAnimalDoc } from './animal';
import { parseSummonDoc } from './parse';
import { readSections } from './read';
import { rowsOf } from './tables';
import { SUMMON_DOC_LIMITS, type ISummonDocResult } from './types';
import { createReport } from './warnings';

const ANIMAL = /animal|animais|companheiro/;

export function parseSpeciesDoc(markdown: string): ISummonDocResult | null {
  if (markdown.length > SUMMON_DOC_LIMITS.bytes) return null;
  const animal = readSections(markdown, createReport()).some((section) =>
    section.blocks.some(
      (block) =>
        block.t === 'table' &&
        rowsOf(block).some(
          (r) => r.key === 'categoria de cadastro' && ANIMAL.test(fold(r.value))
        )
    )
  );
  return animal ? parseAnimalDoc(markdown) : parseSummonDoc(markdown);
}
