import type { TFormValues } from '@/lib/classKitEdits/screen';
import { fieldSpec, parseTarget } from '@/lib/classKitEdits';
import { archetypeFields } from '../ClassData/fields';
import GameTextField from '../GameTextField';
import ImageField from '../ImageField';
import type { IPromptField } from '../PromptModal';

/** Class art is stored at 1440px. */
const UPLOAD_URL = '/api/images?use=class';

const imageField = (
  name: string,
  label: string,
  aspect: 'landscape' | 'portrait',
  onUploadingChange: (uploading: boolean) => void,
  removeClass?: string
): IPromptField => ({
  name,
  label,
  required: false,
  render: (value, onChange) => (
    <>
      <ImageField
        value={value}
        onChange={onChange}
        aspect={aspect}
        allowExternal={false}
        uploadUrl={UPLOAD_URL}
        onUploadingChange={onUploadingChange}
      />
      {removeClass && value && (
        <button
          type="button"
          className={removeClass}
          onClick={() => onChange('')}
        >
          Remover arte do card
        </button>
      )}
    </>
  ),
});

const line = (name: string, label: string): IPromptField => ({
  name,
  label,
  required: false,
});

/** A field whose text is formatted on screen: toolbar and preview. */
const rich = (field: IPromptField, asParagraphs = false): IPromptField => ({
  ...field,
  type: 'multiline',
  render: (value, onChange) => (
    <GameTextField
      label={field.label}
      value={value}
      paragraphs={asParagraphs}
      onChange={onChange}
    />
  ),
});

const paragraphs = (name: string, label: string): IPromptField =>
  rich(
    {
      name,
      label: `${label} (linha em branco separa parágrafos)`,
      required: false,
    },
    true
  );

const multiline = (name: string, label: string): IPromptField => ({
  name,
  label,
  type: 'multiline',
  required: false,
});

const number = (name: string, label: string): IPromptField => ({
  name,
  label,
  type: 'number',
  required: false,
});

/** Fields only reached by their own pencil, by target type. */
const inPlace = (target: string): IPromptField[] => {
  const parsed = parseTarget(target);
  switch (parsed?.type) {
    case 'class':
      return [
        line('name', 'Nome da classe'),
        line('hitDie', 'Dado de Vida (ex.: d8)'),
        line('energyDie', 'Dado de Energia (ex.: d8 (Chi))'),
        line('resourceLabel', 'Recurso do dado (ex.: MP)'),
        number('archetypeLevel', 'Nível a partir do qual há arquétipo'),
        rich(multiline('stanceSwitch', 'Como se troca de postura')),
      ];
    case 'info':
      return [multiline('value', parsed.id)];
    case 'stance':
      return [line('name', 'Nome'), rich(multiline('summary', 'Efeito'))];
    case 'level':
      return [
        multiline('summary', 'Ganhos da classe-base (separados por ;)'),
        number('proficiencyBonus', 'Bônus de proficiência'),
        number('techniquePicks', 'Técnicas novas neste nível'),
        number('abilityScorePoints', 'Pontos de atributo'),
        number('generalTalents', 'Talentos'),
        {
          name: 'archetypeMilestone',
          label: 'Marco do arquétipo',
          required: false,
          options: [
            { value: 'nao', label: 'Não' },
            { value: 'sim', label: 'Sim' },
          ],
        },
      ];
    case 'choice':
      return [
        line('name', 'Nome'),
        multiline('options', 'Opções (uma por linha, na mesma ordem)'),
      ];
    case 'archetype':
      return [
        line('requirement', 'Requisito'),
        line('dc', 'CD'),
        line(
          'profile',
          'Barras de 1 a 5: Ofensividade, Resistência, Controle, Mobilidade, Proteção (ex.: 3, 4, 2, 5, 1)'
        ),
        multiline('profileNote', 'Nota das barras'),
      ];
    default:
      return [];
  }
};

const classFields = (
  removeClass: string,
  onUploading: (uploading: boolean) => void
): IPromptField[] => [
  imageField('image', 'Capa (tela da classe)', 'landscape', onUploading),
  imageField(
    'cardImage',
    'Arte do card (carrossel), vazia usa a capa',
    'portrait',
    onUploading,
    removeClass
  ),
  line('hitDie', 'Dado de Vida (ex.: d8)'),
  line('energyDie', 'Dado de Energia (ex.: d8 (Chi))'),
  line('resourceLabel', 'Recurso do dado (ex.: MP)'),
  line('attributes', 'Atributos'),
  line('roles', 'Papéis (separados por vírgula)'),
  line('identity', 'Frase de identidade'),
  line('shortDescription', 'Descrição curta (card), vazia usa a identidade'),
  paragraphs('presentation', 'Apresentação'),
  paragraphs('rules', 'Regras que valem para toda a classe'),
  line('armor', 'Armaduras'),
  line('weapons', 'Armas'),
  line('shields', 'Escudos'),
  line('hpAtFirstLevel', 'PV no 1º nível (card da classe)'),
  line('hpPerLevel', 'PV nos níveis seguintes (card da classe)'),
  {
    name: 'isUnique',
    label: 'Classe única (só um personagem no mundo pode tê-la)',
    required: false,
    options: [
      { value: 'nao', label: 'Não' },
      { value: 'sim', label: 'Sim' },
    ],
  },
  line('aliases', 'Variantes do nome (separadas por vírgula)'),
];

/**
 * The fields of the class or of an archetype, filled with the values it opened
 * with, or just the ones named in `only`. Abilities have their own form
 * (`PowerForm`).
 */
export function formFields(
  target: string,
  values: TFormValues,
  removeClass: string,
  onUploading: (uploading: boolean) => void,
  only?: string[]
): IPromptField[] {
  let fields: IPromptField[];
  if (only) {
    const all = [
      ...inPlace(target),
      ...(target === 'class' ? classFields(removeClass, onUploading) : []),
    ];
    fields = only.flatMap((name) => {
      const found = all.find((field) => field.name === name);
      // A set with no options has none to rename.
      return found && (name !== 'options' || values.options) ? [found] : [];
    });
  } else if (target === 'class') {
    fields = classFields(removeClass, onUploading);
  } else {
    const [name, description] = archetypeFields();
    fields = [
      name,
      imageField('image', 'Imagem do arquétipo', 'landscape', onUploading),
      line('tagline', 'Citação'),
      line('roles', 'Papéis (separados por vírgula)'),
      // The kit keeps it as paragraphs.
      rich({ ...description, label: 'Descrição' }, true),
    ];
  }
  // Required only where there is something to lose: a piece that never had the
  // value must not block the other fields.
  return fields.map((field) => ({
    ...field,
    initialValue: values[field.name] ?? '',
    required:
      // An image can be removed; a text cannot be emptied where required.
      (!field.render || field.type === 'multiline') &&
      !!values[field.name] &&
      !!fieldSpec({ target, field: field.name })?.required,
  }));
}
