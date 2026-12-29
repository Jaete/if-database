'use client';

import type { ISummonOrigin } from '@/db/summons/summon';
import { useCssHandles } from '@/hooks/useCssHandles';
import { slugify } from '@/lib/raceDoc/text';
import { isEmpty, put, slugProblem } from '../draft';
import { useFieldError } from '../formContext';
import CheckboxInput from '../CheckboxInput';
import NumberInput from '../NumberInput';
import SelectInput from '../SelectInput';
import TextInput from '../TextInput';
import { useClassCatalog } from './useClassCatalog';
import OriginSectionHandles from './handles';

interface IProps {
  value: ISummonOrigin | undefined;
  onChange: (next: ISummonOrigin | undefined) => void;
  /**
   * Free name or list, once the person has decided it (by the checkbox or by
   * typing); null while the catalog still tells.
   */
  freeClass: boolean | null;
  freeArchetype: boolean | null;
  onFreeClass: (next: boolean | null) => void;
  onFreeArchetype: (next: boolean | null) => void;
}

const BLANK: ISummonOrigin = { classSlug: '', className: '' };

/** Class and archetype the species comes from, registered or not yet. */
const OriginSection = ({
  value,
  onChange,
  freeClass,
  freeArchetype,
  onFreeClass,
  onFreeArchetype,
}: IProps) => {
  const handles = useCssHandles(OriginSectionHandles);
  const { classes, failed } = useClassCatalog();
  const classError = useFieldError('origin.classSlug');

  const origin = value ?? BLANK;
  const known = classes?.find((c) => c.slug === origin.classSlug);
  const classIsFree =
    freeClass ??
    (failed ||
      (!!origin.className && !origin.classSlug) ||
      (!!classes && !!origin.classSlug && !known));
  const archetypeKnown = known?.archetypes.some(
    (a) => a.slug === origin.archetypeSlug
  );
  const archetypeIsFree =
    freeArchetype ??
    (classIsFree || (!!classes && !!origin.archetypeName && !archetypeKnown));

  /** An origin with nothing in it is no origin. */
  const emit = (next: ISummonOrigin) => {
    const rest: Partial<ISummonOrigin> = { ...next };
    if (!rest.classSlug) delete rest.classSlug;
    if (!rest.className) delete rest.className;
    onChange(isEmpty(rest) ? undefined : next);
  };

  const pickClass = (slug: string) => {
    const klass = classes?.find((c) => c.slug === slug);
    const next: ISummonOrigin = {
      classSlug: klass?.slug ?? '',
      className: klass?.name ?? '',
      ...(origin.unlockLevel ? { unlockLevel: origin.unlockLevel } : {}),
    };
    onFreeArchetype(null);
    emit(next);
  };

  const pickArchetype = (slug: string) => {
    const archetype = known?.archetypes.find((a) => a.slug === slug);
    emit(
      put(
        put(origin, 'archetypeSlug', archetype?.slug),
        'archetypeName',
        archetype?.name
      )
    );
  };

  const options = (
    empty: string,
    list: { slug: string; name: string }[],
    slug: string,
    name: string
  ): [string, string][] => [
    ['', empty],
    // What is stored stays on screen while the list loads.
    ...(slug && !list.some((o) => o.slug === slug)
      ? [[slug, name || slug] as [string, string]]
      : []),
    ...list.map((o): [string, string] => [o.slug, o.name]),
  ];

  return (
    <div className={handles.smfOrigin} data-path="origin">
      <div className={handles.smfOriginPair}>
        {classIsFree ? (
          <TextInput
            label="Nome da classe"
            path="origin.className"
            value={origin.className}
            error={slugProblem(origin.className) ?? classError}
            onChange={(name) => {
              onFreeClass(true);
              emit({ ...origin, className: name, classSlug: slugify(name) });
            }}
          />
        ) : (
          <SelectInput
            label="Classe"
            path="origin.classSlug"
            value={origin.classSlug}
            options={options(
              classes ? 'Sem classe de origem' : 'Carregando classes...',
              classes ?? [],
              origin.classSlug,
              origin.className
            )}
            onChange={pickClass}
          />
        )}
        <NumberInput
          label="Nível de desbloqueio"
          path="origin.unlockLevel"
          value={origin.unlockLevel}
          onChange={(level) => emit(put(origin, 'unlockLevel', level))}
        />
      </div>
      <CheckboxInput
        label="Classe ainda não cadastrada"
        checked={classIsFree}
        onChange={onFreeClass}
      />
      {archetypeIsFree ? (
        <TextInput
          label="Nome do arquétipo"
          path="origin.archetypeName"
          value={origin.archetypeName}
          error={slugProblem(origin.archetypeName)}
          onChange={(name) => {
            onFreeArchetype(true);
            emit(
              put(
                put(origin, 'archetypeName', name),
                'archetypeSlug',
                slugify(name)
              )
            );
          }}
        />
      ) : (
        <SelectInput
          label="Arquétipo"
          path="origin.archetypeName"
          value={origin.archetypeSlug ?? ''}
          disabled={!origin.classSlug}
          options={options(
            origin.classSlug ? 'Sem arquétipo' : 'Escolha a classe antes',
            known?.archetypes ?? [],
            origin.archetypeSlug ?? '',
            origin.archetypeName ?? ''
          )}
          onChange={pickArchetype}
        />
      )}
      <CheckboxInput
        label="Arquétipo ainda não cadastrado"
        checked={archetypeIsFree}
        onChange={onFreeArchetype}
      />
      {(classIsFree || archetypeIsFree) && (
        <p>
          Fica o nome. Quando existir no banco, desmarque e escolha na lista.
        </p>
      )}
    </div>
  );
};

export default OriginSection;
