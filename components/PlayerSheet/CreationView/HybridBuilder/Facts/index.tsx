'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { isBloodReady } from '@/lib/hybrid/builder';
import type { IHybridResult } from '@/lib/hybrid/rules';
import {
  hybridBiology,
  hybridGrants,
  hybridLanguages,
  hybridSpeed,
} from '@/lib/hybrid/sheet';
import { hybridBonus, resolveBonus, type IGrantEntry } from '@/lib/raceRules';
import { ATTRIBUTE_KEYS, attributeShort, speedText } from '../format';
import HybridBuilderHandles from '../handles';
import type { THybridBuilder } from '../useHybridBuilder';

interface IProps {
  builder: THybridBuilder;
  result: IHybridResult;
}

const grantText = (entry: IGrantEntry) => {
  if (entry.kind === 'fixedSkill') {
    return `${entry.skill}${entry.expertise === 'always' ? ' (especialização)' : ''}`;
  }
  const [one, many] = {
    skills: ['perícia à escolha', 'perícias à escolha'],
    versatile: ['escolha versátil', 'escolhas versáteis'],
    languages: ['idioma à escolha', 'idiomas à escolha'],
    talents: ['talento à escolha', 'talentos à escolha'],
  }[entry.kind];
  return `${entry.n} ${entry.n > 1 ? many : one}`;
};

const grantNote = (entry: IGrantEntry) => {
  if (entry.kind === 'fixedSkill') return entry.label;
  const where = entry.kind === 'talents' ? 'Nível 1' : 'Perícias';
  return [
    [entry.label, entry.only?.join(', ')].filter(Boolean).join(': '),
    `Escolhe no passo ${where}.`,
  ]
    .filter(Boolean)
    .join('. ');
};

/** What the character gets on the sheet, as the choices stand. */
const Facts = ({ builder, result }: IProps) => {
  const handles = useCssHandles(HybridBuilderHandles);
  const ready = isBloodReady(result);
  const totals = ready
    ? resolveBonus(hybridBonus(result), builder.picks)
    : undefined;
  const attributes = ATTRIBUTE_KEYS.filter((k) => totals?.[k])
    .map((k) => `+${totals![k]} ${attributeShort(k)}`)
    .join(' · ');
  const speed = speedText(
    hybridSpeed(result, builder.book!.rows, builder.staffSpeed)
  );
  const waiting = result.traits
    .filter((t) => t.pendingAnatomy)
    .map((t) => t.ref.name);
  const bio = hybridBiology(result);
  const grants = hybridGrants(builder.mixed, result);
  const unknown = ready ? 'A staff confirma' : 'Vem do Sangue Forte';

  return (
    <dl className={handles.crMixList}>
      <div>
        <dt>Atributos</dt>
        <dd>{attributes || 'A distribuir'}</dd>
      </div>
      <div>
        <dt>Deslocamento</dt>
        <dd>
          {speed || unknown}
          {waiting.length > 0 && (
            <small>
              {waiting.join(', ')}: o número só entra se o narrador liberar.
            </small>
          )}
        </dd>
      </div>
      <div>
        <dt>Tamanho</dt>
        <dd>{bio.size || unknown}</dd>
      </div>
      <div>
        <dt>Idiomas</dt>
        <dd>
          {result.origins.length > 0
            ? hybridLanguages(result).join(', ')
            : 'Vêm das origens'}
        </dd>
      </div>
      <div>
        <dt>Perícias</dt>
        <dd>
          {grants.length > 0
            ? grants.map((entry, i) => (
                <span key={i}>
                  {grantText(entry)}
                  {grantNote(entry) && <small>{grantNote(entry)}</small>}
                </span>
              ))
            : ready
              ? 'Nenhuma pela raça'
              : 'Vêm das habilidades'}
        </dd>
      </div>
      {bio.maturity && (
        <div>
          <dt>Idade</dt>
          <dd>
            Adulto aos {bio.maturity.replace(/^Aproximadamente /, '')}
            {bio.longevity && <small>Vive {bio.longevity}</small>}
          </dd>
        </div>
      )}
    </dl>
  );
};

export default Facts;
