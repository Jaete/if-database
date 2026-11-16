'use client';

import { useEffect, useState } from 'react';
import type { IPlanGrant, IFeaturePick } from '@/lib/levelUp';
import type { IGrantPick, IPendingGrant } from '@/lib/grantedTalents';
import type { IPendingFeaturePick } from '@/lib/pendingPicks';
import { useEditing } from './EditingContext';
import { useLevelUp } from './LevelUpContext';

/** Uma concessão `oneOf` ainda sem resposta (as de alternativa só informam). */
export const isOpenGrant = (g: IPendingGrant) =>
  g.target.kind === 'oneOf' && !g.because && !!g.options;

/**
 * Responder as escolhas pendentes da ficha (concessões `oneOf` e características
 * com `choice` de um nível já alcançado).
 *
 * Duas portas, as mesmas do servidor:
 *   - o DONO grava na hora (a ficha volta já resolvida);
 *   - a STAFF em modo de edição escreve no rascunho, como em qualquer campo da
 *     ficha, e grava pela barra de salvar. É a única que pode escolher opção
 *     travada, e com motivo (ele viaja num `reason` transitório do registro,
 *     que o servidor tira antes de gravar e leva para a auditoria).
 * Toda a validação é do servidor: aqui só se decide para onde a resposta vai.
 */
export const usePendingPicks = () => {
  const { editable, objects, setField } = useEditing();
  const { access, answerPicks, player } = useLevelUp();
  // Em criação quem responde é o assistente.
  const approved = !player.status || player.status === 'approved';
  const viaDraft = editable && access.isStaff;
  const canAnswer = approved && (access.isOwner || viaDraft);

  const grantDraft = objects<IGrantPick & { reason?: string }>('grantPicks');
  const featureDraft = objects<IFeaturePick>('featurePicks');
  const savedGrants = (player.grantPicks ?? []) as IGrantPick[];
  const savedFeatures = (player.featurePicks ?? []) as IFeaturePick[];

  /** O que o rascunho já escolheu nesta concessão (ainda não salvo). */
  const draftGrantNames = (id: string) =>
    grantDraft
      .filter(
        (p) =>
          p.grant === id &&
          !savedGrants.some((s) => s.grant === p.grant && s.name === p.name)
      )
      .map((p) => p.name);

  /** O que o rascunho já escolheu nesta característica (ainda não salvo). */
  const draftFeatureValue = (feature: string, level: number) =>
    featureDraft.find(
      (p) =>
        p.feature === feature &&
        Number(p.level) === level &&
        !savedFeatures.some(
          (s) => s.feature === p.feature && Number(s.level) === level
        )
    )?.value;

  const chooseGrant = async (
    item: IPendingGrant,
    names: string[],
    reasons: Record<string, string>
  ): Promise<string | null> => {
    if (!viaDraft) {
      return answerPicks({ grants: [{ grant: item.id, names }], features: [] });
    }
    setField('grantPicks', [
      ...grantDraft.filter((p) => p.grant !== item.id),
      ...names.map((name) => ({
        grant: item.id,
        name,
        level: item.level,
        ...(reasons[name] ? { reason: reasons[name].trim() } : {}),
      })),
    ]);
    return null;
  };

  const chooseFeature = async (
    item: IPendingFeaturePick,
    value: string
  ): Promise<string | null> => {
    if (!viaDraft) {
      return answerPicks({
        grants: [],
        features: [{ feature: item.feature, value }],
      });
    }
    setField('featurePicks', [
      ...featureDraft.filter(
        (p) => !(p.feature === item.feature && Number(p.level) === item.level)
      ),
      { feature: item.feature, value, level: item.level },
    ]);
    return null;
  };

  return {
    canAnswer,
    viaDraft,
    draftGrantNames,
    draftFeatureValue,
    chooseGrant,
    chooseFeature,
  };
};

/**
 * As opções de cada concessão pendente, com a trava de pré-requisito e o motivo
 * (o plano do servidor). Só carrega quando alguém pode responder e há
 * concessão aberta; recarrega quando o conjunto pendente muda (uma resposta
 * salva tira a concessão da lista).
 */
export const usePendingGrantPlans = (
  playerId: string,
  openIds: readonly string[],
  enabled: boolean
) => {
  const [plans, setPlans] = useState<IPlanGrant[]>([]);
  const [failed, setFailed] = useState(false);
  const signature = openIds.join('|');

  useEffect(() => {
    if (!enabled || !signature) return;
    let alive = true;
    fetch(`/api/embed/players/${playerId}/picks`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { grants?: IPlanGrant[] } | null) => {
        if (!alive) return;
        setFailed(!data);
        if (data?.grants) setPlans(data.grants);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [playerId, signature, enabled]);

  return { plans, failed };
};
