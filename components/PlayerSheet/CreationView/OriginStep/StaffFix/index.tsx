'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { ORIGIN_TABLE } from '@/lib/originCities';
import LevelUpPill from '../../../LevelUpPill';
import { useCrossEvolutions } from '../../../useCrossEvolutions';
import { useStep } from '../../useStep';
import LevelUpButton from '@/components/LevelUpButton';
import CreationViewHandles from '../../handles';
import StaffFixHandles from './handles';

const CITIES = [
  ...new Map(
    ORIGIN_TABLE.flatMap((row) => [row.F, row.M]).map((c) => [c.slug, c])
  ).values(),
];

// Not a slug: slugs have no underscores.
const NONE = '__none';

/** The staff's correction of sex, origin and evolution. Saved at once. */
const StaffFix = () => {
  const handles = useCssHandles(StaffFixHandles);
  const view = useCssHandles(CreationViewHandles);
  const { creation, data, player } = useStep();
  const { origin } = data;
  const { list, failed, retry } = useCrossEvolutions(true);

  const current = origin.decision?.evolution;
  const evolutions = [
    ...list,
    ...[current, origin.offer?.evolution].flatMap((e) =>
      e && !list.some((l) => l.slug === e.slug) ? [e] : []
    ),
  ].filter((e, i, all) => all.findIndex((o) => o.slug === e.slug) === i);

  const select = (
    label: string,
    value: string,
    options: [string, string][],
    onChange: (value: string) => void
  ) => (
    <label className={view.crField}>
      <span>{label}</span>
      <select
        className={`${view.crInput} ${handles.crSelect}`}
        value={value}
        disabled={!creation.canEdit || creation.saving}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <section className={handles.crStaff} aria-labelledby="cr-staff-title">
      <header>
        <h4 id="cr-staff-title">Correção da staff</h4>
        <LevelUpPill tone="muted">só a staff vê</LevelUpPill>
      </header>
      <div className={handles.crStaffGrid}>
        {select(
          'Sexo',
          (player as { sex?: string }).sex ?? '',
          [
            ['', 'Não definido'],
            ['F', 'Feminino'],
            ['M', 'Masculino'],
          ],
          (sex) => creation.patch({ fields: { sex } })
        )}
        {select(
          'Origem',
          origin.city?.slug ?? '',
          [
            ['', 'Não definida'],
            ...CITIES.map((c): [string, string] => [c.slug, c.name]),
          ],
          (originCity) => creation.patch({ fields: { originCity } })
        )}
        {select(
          'Evolução',
          current?.slug ?? (origin.decision?.status === 'refused' ? NONE : ''),
          [
            ['', 'Sem decisão'],
            [NONE, 'Nenhuma'],
            ...evolutions.map((e): [string, string] => [e.slug, e.name]),
          ],
          // `null` removes it (recorded as refused); '' clears the decision.
          (slug) =>
            creation.patch({
              fields: { crossEvolution: slug === NONE ? null : slug },
            })
        )}
      </div>
      {failed && (
        <p role="alert">
          A lista de evoluções não carregou.{' '}
          <LevelUpButton variant="ghost" onClick={retry}>
            Tentar de novo
          </LevelUpButton>
        </p>
      )}
      <p>
        Vale na hora e aparece no histórico com o seu nome. Trocar o sexo ou a
        origem não refaz a rolagem nem abre a oferta: para dar a evolução,
        escolha-a na lista. Na criação, o bônus de atributo entra sozinho.
      </p>
    </section>
  );
};

export default StaffFix;
