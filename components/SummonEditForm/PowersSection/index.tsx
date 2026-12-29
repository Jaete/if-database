'use client';

import { useSummons } from '@/app/context/SummonsContext';
import type {
  ISummon,
  ISummonPower,
  ISummonValue,
  TSummonActor,
  TSummonSection,
  TUse,
} from '@/db/summons/summon';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { IInvokerContext } from '@/lib/summon/formula';
import { usesOf } from '@/lib/summon/uses';
import { ChevronDownIcon, TrashIcon } from '../../Icons';
import Segmented from '../../Segmented';
import Activations from '../Activations';
import AreaInput from '../AreaInput';
import CheckboxInput from '../CheckboxInput';
import Costs from '../Costs';
import { contextOf } from '../creatureContext';
import { newId, put, setPowerForm, withActivations } from '../draft';
import Limits from '../Limits';
import NumberInput from '../NumberInput';
import SelectInput from '../SelectInput';
import TextInput from '../TextInput';
import ValueFields from './ValueFields';
import PowersSectionHandles from './handles';

interface IProps {
  draft: ISummon;
  openId: string | null;
  onOpen: (id: string | null) => void;
  onChange: (change: (draft: ISummon) => ISummon) => void;
  invoker: IInvokerContext;
  /** Abilities whose actor still follows the activation. */
  suggested: string[];
  onSuggested: (ids: string[]) => void;
}

const SECTIONS: [TSummonSection, string][] = [
  ['command', 'Comando'],
  ['trait', 'Habilidade'],
  ['action', 'Ação'],
  ['bonusAction', 'Ação Bônus'],
  ['reaction', 'Reação'],
];

const actorsOf = (owner: string): [TSummonActor, string][] => [
  ['summoner', owner === 'responsável' ? 'Responsável' : 'Invocador'],
  ['summon', 'Criatura'],
  ['none', 'Ninguém'],
];

const TEXTS = [
  ['classPowerId', 'Habilidade de classe ligada (só a staff vê)'],
  ['range', 'Alcance'],
  ['target', 'Alvo'],
  ['duration', 'Duração'],
  ['trigger', 'Gatilho'],
  ['requirements', 'Requisitos'],
] as const;

const PowersSection = ({
  draft,
  openId,
  onOpen,
  onChange,
  invoker,
  suggested,
  onSuggested,
}: IProps) => {
  const handles = useCssHandles(PowersSectionHandles);
  const owner = useSummons().use === 'animal' ? 'responsável' : 'invocador';

  return (
    <div className={handles.smfPowers} data-path="powers">
      {draft.powers.map((power, index) => {
        const open = openId === power.id;
        const label = power.name || 'Habilidade sem nome';
        const path = `powers[${index}]`;
        const change = (next: (p: ISummonPower) => ISummonPower) =>
          onChange((d) => ({
            ...d,
            powers: d.powers.map((p) => (p.id === power.id ? next(p) : p)),
          }));
        const context = open
          ? contextOf(
              draft,
              draft.forms.find(
                (f) => !power.formIds?.length || power.formIds.includes(f.id)
              )?.id,
              invoker
            )
          : { invoker };
        const values = power.values ?? [];
        const setValues = (next: ISummonValue[]) =>
          change((p) => put(p, 'values', next.length ? next : undefined));
        const toggle = () => onOpen(open ? null : power.id);

        return (
          <div key={power.id} className={handles.smfCard} data-path={path}>
            <div
              className={`${handles.smfCardHead} ${handles.smfCardHeadPlain}`}
            >
              <button
                type="button"
                className={handles.smfCardOpen}
                aria-expanded={open}
                onClick={toggle}
              >
                {label}
                <small className={handles.smfCardMeta}>
                  {SECTIONS.find(([key]) => key === power.section)?.[1]}.{' '}
                  {power.actor === 'none'
                    ? 'Não gasta ação de ninguém.'
                    : power.actor === 'summoner'
                      ? `Quem gasta é o ${owner}.`
                      : 'Quem gasta é a criatura.'}
                </small>
              </button>
              <span className={handles.smfTools}>
                <button
                  type="button"
                  className={`${handles.smfTool} ${applyModifiers(handles.smfTool, 'danger')}`}
                  aria-label={`Remover ${label}`}
                  onClick={() =>
                    onChange((d) => ({
                      ...d,
                      powers: d.powers.filter((p) => p.id !== power.id),
                    }))
                  }
                >
                  <TrashIcon />
                </button>
                <button
                  type="button"
                  className={handles.smfTool}
                  aria-label={`${open ? 'Fechar' : 'Editar'} ${label}`}
                  aria-expanded={open}
                  onClick={toggle}
                >
                  <ChevronDownIcon />
                </button>
              </span>
            </div>
            {open && (
              <div className={handles.smfCardBody}>
                <div className={handles.smfPair}>
                  <TextInput
                    label="Nome"
                    path={`${path}.name`}
                    value={power.name}
                    onChange={(name) => change((p) => ({ ...p, name }))}
                  />
                  <SelectInput
                    label="Seção"
                    path={`${path}.section`}
                    value={power.section}
                    options={SECTIONS}
                    onChange={(section) =>
                      change((p) => ({
                        ...p,
                        section: section as TSummonSection,
                      }))
                    }
                  />
                  <SelectInput
                    label="Quem gasta a ação"
                    path={`${path}.actor`}
                    value={power.actor}
                    options={actorsOf(owner)}
                    onChange={(actor) => {
                      onSuggested(suggested.filter((id) => id !== power.id));
                      change((p) => ({ ...p, actor: actor as TSummonActor }));
                    }}
                  />
                  <NumberInput
                    label="Nível"
                    path={`${path}.level`}
                    value={power.level}
                    onChange={(level) => change((p) => put(p, 'level', level))}
                  />
                </div>
                <div role="group" aria-label="Formas que têm a habilidade">
                  <p className={handles.smfFormsHint}>Formas que têm</p>
                  {draft.forms.map((form, i) => (
                    <CheckboxInput
                      key={form.id}
                      label={form.name || `Forma ${i + 1}`}
                      checked={
                        !power.formIds?.length ||
                        power.formIds.includes(form.id)
                      }
                      onChange={(has) =>
                        onChange(
                          (d) => setPowerForm(d, index, form.id, has) ?? d
                        )
                      }
                    />
                  ))}
                </div>
                {usesOf(draft).length > 1 && (
                  <div data-path={`${path}.uses`}>
                    <p className={handles.smfFormsHint}>Em que uso ela vale</p>
                    <Segmented
                      label={`Uso de ${label}`}
                      value={power.uses?.length === 1 ? power.uses[0] : 'both'}
                      options={[
                        { value: 'both', label: 'Os dois' },
                        { value: 'summon', label: 'Invocação' },
                        { value: 'animal', label: 'Animal' },
                      ]}
                      onChange={(next) =>
                        change((p) =>
                          put(
                            p,
                            'uses',
                            next === 'both' ? undefined : [next as TUse]
                          )
                        )
                      }
                    />
                  </div>
                )}
                <Activations
                  value={power}
                  path={path}
                  onChange={(usage) =>
                    change((p) =>
                      withActivations(p, usage, suggested.includes(p.id))
                    )
                  }
                />
                <div className={handles.smfPair}>
                  {TEXTS.map(([key, title]) => (
                    <TextInput
                      key={key}
                      label={title}
                      path={`${path}.${key}`}
                      value={power[key]}
                      onChange={(text) => change((p) => put(p, key, text))}
                    />
                  ))}
                </div>
                <Costs
                  value={power}
                  path={path}
                  context={context}
                  onChange={(usage) =>
                    change((p) =>
                      put(
                        p,
                        'costs',
                        usage.costs?.length ? usage.costs : undefined
                      )
                    )
                  }
                />
                <Limits
                  value={power}
                  path={path}
                  context={context}
                  onChange={(usage) =>
                    change((p) =>
                      put(
                        p,
                        'limits',
                        usage.limits?.length ? usage.limits : undefined
                      )
                    )
                  }
                />
                {values.map((value, i) => (
                  <ValueFields
                    key={i}
                    value={value}
                    path={`${path}.values[${i}]`}
                    context={context}
                    onChange={(next) =>
                      setValues(values.map((v, j) => (j === i ? next : v)))
                    }
                    onRemove={() => setValues(values.filter((_, j) => j !== i))}
                  />
                ))}
                <button
                  type="button"
                  className={handles.smfFormsAdd}
                  onClick={() =>
                    setValues([...values, { label: '', formula: '' }])
                  }
                >
                  Adicionar valor com fórmula
                </button>
                <AreaInput
                  label="Resumo"
                  path={`${path}.summary`}
                  value={power.summary}
                  onChange={(text) => change((p) => put(p, 'summary', text))}
                />
                <AreaInput
                  tall
                  label="Descrição completa"
                  path={`${path}.description`}
                  value={power.description}
                  onChange={(text) =>
                    change((p) => put(p, 'description', text))
                  }
                />
              </div>
            )}
          </div>
        );
      })}
      <button
        type="button"
        className={handles.smfFormsAdd}
        disabled={draft.powers.length >= 60}
        onClick={() => {
          const id = newId('habilidade');
          onChange((d) => ({
            ...d,
            powers: [
              ...d.powers,
              {
                id,
                name: '',
                section: 'trait',
                actor: 'summoner',
                activations: [{ kind: 'standard' }],
              },
            ],
          }));
          onSuggested([...suggested, id]);
          onOpen(id);
        }}
      >
        Adicionar habilidade
      </button>
    </div>
  );
};

export default PowersSection;
