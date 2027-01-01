'use client';

import type { IKitSheetFaith } from '@/lib/classRules/faith';
import type { IKitSheetDevotion } from '@/lib/pantheon/devotionRules';
import { useCssHandles } from '@/hooks/useCssHandles';
import LevelUpButton from '../../../LevelUpButton';
import EditableText from '../../EditableText';
import { useEditing } from '../../EditingContext';
import KitArchetypeHandles from '../../KitArchetype/handles';
import KitReader, { type IKitRow } from '../../KitReader';
import KitAbilitiesHandles from '../handles';

interface IProps {
  devotion: IKitSheetDevotion;
  faith?: IKitSheetFaith;
}

const AFFINITY = { sagrada: 'Sagrada', sombria: 'Sombria' };

/** The Deific Order, the Domains and what they give. */
const KitDevotion = ({ devotion, faith }: IProps) => {
  const handles = useCssHandles(KitAbilitiesHandles);
  const own = useCssHandles(KitArchetypeHandles);
  const { editable, value, setField } = useEditing();
  const draftDc = editable ? value('faith.dc') : undefined;
  const { ability, channel, aspect, domains } = devotion;

  const row = (
    key: string,
    level: number,
    name: string,
    text: string,
    tag: string,
    earned = true
  ): IKitRow => ({
    key,
    level,
    name,
    tag,
    has: earned,
    entry: { key, level, name, description: text },
  });

  const rows = [
    ...(ability
      ? [row('order', ability.level, ability.name, ability.text, 'Ordem')]
      : []),
    ...domains.flatMap((domain) =>
      domain.powers.map((p) =>
        row(
          `${domain.slug}-${p.level}`,
          p.level,
          p.name,
          p.text,
          p.earned ? domain.name : `${domain.name} · ainda por vir`,
          p.earned
        )
      )
    ),
    ...(aspect
      ? [row('aspect', aspect.level, aspect.name, aspect.text, 'Aspecto')]
      : []),
  ].sort((a, b) => a.level - b.level);

  const facts = [
    ['Divindade', devotion.deity],
    ['Ordem', devotion.order],
    ['Afinidade', devotion.affinity && AFFINITY[devotion.affinity]],
    ['Domínios', domains.map((d) => d.name).join(', ')],
    ['Arma predileta', devotion.weapon],
    ['Canalizar Energia', channel?.value],
  ].filter((f): f is [string, string] => !!f[1]);

  return (
    <section>
      <h3 className={handles.kitHeading}>Devoção</h3>
      <dl className={own.kitChoices}>
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
        {faith?.dc !== undefined && (
          <div>
            <dt>CD de Fé</dt>
            <dd>
              <EditableText
                path="faith.dc"
                label="CD de Fé"
                as="number"
                placeholder={String(faith.ruleDc ?? faith.dc)}
              >
                {faith.dc}
              </EditableText>
              {draftDc !== undefined && Number(draftDc) !== faith.ruleDc && (
                <>
                  {' '}
                  Pela regra seria {faith.ruleDc}.
                  <LevelUpButton
                    variant="ghost"
                    onClick={() => setField('faith.dc', undefined)}
                  >
                    Voltar ao da regra
                  </LevelUpButton>
                </>
              )}
            </dd>
          </div>
        )}
      </dl>
      <KitReader label="Poderes da devoção" rows={rows} />
    </section>
  );
};

export default KitDevotion;
