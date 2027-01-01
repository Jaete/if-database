'use client';

import type { IKitArchetypeOption } from '@/lib/levelUp';
import { ATTRIBUTE_LABELS, hpGainOf } from '@/lib/levelUp';
import { fixedHpGain } from '@/lib/classRules/hp';
import { useCssHandles } from '@/hooks/useCssHandles';
import KitFlowHandles from '../../KitFlow/handles';

interface IProps {
  option: IKitArchetypeOption;
  /** Level of the sheet. */
  level: number;
  /** The class has an archetype with Mana. */
  givesMana: boolean;
}

/** How the Mana the archetype gives adds up, when no roll is in the way. */
const manaNote = (
  { die, mod, to, fromLevel, attribute }: Required<IKitArchetypeOption>['mana'],
  level: number
) => {
  const uses = `Usa ${ATTRIBUTE_LABELS[attribute][0]}.`;
  const first = hpGainOf(die, mod);
  const each = hpGainOf(fixedHpGain(die), mod);
  const after = level - fromLevel;
  if (to !== first + after * each) return uses;
  if (!after) return `${first} pelo nível ${fromLevel}. ${uses}`;
  return `${first} pelo nível ${fromLevel} e ${each} por nível, do ${fromLevel + 1} ao ${level}. ${uses}`;
};

/** What the circles of an archetype that casts give at this level. */
const castingNote = (opensAt: number[], level: number) => {
  const top = opensAt.filter((at) => at <= level).length - 1;
  if (top < 0) {
    return { open: 'Ainda não', note: `A partir do nível ${opensAt[0]}.` };
  }
  const next = opensAt[top + 1];
  return {
    open: top === 0 ? 'Truques' : `Truques ao ${top}º círculo`,
    note: `Aprendidas uma a uma; nenhuma entra agora.${
      next ? ` O ${top + 1}º círculo abre no nível ${next}.` : ''
    }`,
  };
};

/** Before and after of the reserves the archetype touches. */
const Changes = ({ option, level, givesMana }: IProps) => {
  const handles = useCssHandles(KitFlowHandles);
  const { hpMax, hitDie, mana, chiMax, chiDie, casting } = option;
  if (!hitDie && !mana && !chiMax && !chiDie && !casting) return null;
  const spells = casting && castingNote(casting.opensAt, level);
  const perLevel = chiDie
    ? fixedHpGain(chiDie.to) - fixedHpGain(chiDie.from)
    : 0;

  return (
    <>
      <table className={handles.kfChanges}>
        <caption>O que muda na sua ficha</caption>
        <thead>
          <tr>
            <th scope="col">Na ficha</th>
            <th scope="col">Antes</th>
            <th scope="col">Depois</th>
          </tr>
        </thead>
        <tbody>
          {hpMax && (
            <tr>
              <th scope="row">Vida máxima</th>
              <td>{hpMax.from} PV</td>
              <td>
                <b>{hpMax.to} PV</b>
                <small>Conta os níveis já concluídos.</small>
              </td>
            </tr>
          )}
          {hitDie && (
            <tr>
              <th scope="row">Dado de Vida</th>
              <td>d{hitDie.from}</td>
              <td>
                <b>d{hitDie.to}</b>
                <small>
                  Metade fixa de {fixedHpGain(hitDie.to)}, em todos os níveis.
                  As rolagens antigas ficam como estão.
                </small>
              </td>
            </tr>
          )}
          {mana && (
            <tr>
              <th scope="row">Mana</th>
              <td>{mana.from ? `${mana.from} MP` : 'Não tem'}</td>
              <td>
                {level < mana.fromLevel ? (
                  <small>A partir do nível {mana.fromLevel}.</small>
                ) : (
                  <>
                    <b>{mana.to} MP</b>
                    <small>{manaNote(mana, level)}</small>
                  </>
                )}
              </td>
            </tr>
          )}
          {spells && (
            <tr>
              <th scope="row">Magias</th>
              <td>Não conjura</td>
              <td>
                <b>{spells.open}</b>
                <small>{spells.note}</small>
              </td>
            </tr>
          )}
          {chiMax && (
            <tr>
              <th scope="row">Chi máximo</th>
              <td>{chiMax.from} PC</td>
              <td>
                <b>{chiMax.to} PC</b>
                {chiDie?.swap && level >= chiDie.fromLevel && (
                  <small>
                    d{chiDie.to} e {ATTRIBUTE_LABELS[chiDie.swap.attribute][0]}{' '}
                    no lugar de {ATTRIBUTE_LABELS[chiDie.swap.from][0]}, do{' '}
                    {chiDie.fromLevel} ao {level}. Os dados já rolados ficam,
                    ajustados em {perLevel > 0 ? '+' : ''}
                    {perLevel}.
                  </small>
                )}
                {chiDie && !chiDie.swap && level >= chiDie.fromLevel && (
                  <small>
                    {perLevel > 0 ? '+' : ''}
                    {perLevel} por nível, do {chiDie.fromLevel} ao {level}. As
                    rolagens antigas ficam como estão.
                  </small>
                )}
              </td>
            </tr>
          )}
          {chiDie && (
            <tr>
              <th scope="row">Dado de Chi</th>
              <td>d{chiDie.from}</td>
              <td>
                <b>d{chiDie.to}</b>
                <small>
                  Metade fixa de {fixedHpGain(chiDie.to)},{' '}
                  {level < chiDie.fromLevel
                    ? `a partir do nível ${chiDie.fromLevel}`
                    : 'a partir do próximo nível'}
                  {chiDie.swap &&
                    `, somando ${ATTRIBUTE_LABELS[chiDie.swap.attribute][0]} no lugar de ${ATTRIBUTE_LABELS[chiDie.swap.from][0]}`}
                  .
                </small>
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {!hitDie && (
        <p className={handles.kfChangesSame}>
          {chiMax || chiDie
            ? `A vida não muda${!mana && givesMana ? ', e ele não recebe Mana' : ''}.`
            : 'Vida e Chi não mudam.'}
        </p>
      )}
    </>
  );
};

export default Changes;
