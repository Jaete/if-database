import type { TFormValues } from '@/lib/classKitEdits/screen';
import { fieldSpec } from '@/lib/classKitEdits';
import { archetypeFields, featureFields } from '../ClassData/fields';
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

const paragraphs = (name: string, label: string): IPromptField => ({
  name,
  label: `${label} (linha em branco separa parágrafos)`,
  type: 'multiline',
  required: false,
});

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

/** The fields of one target, filled with the values it opened with. */
export function formFields(
  target: string,
  values: TFormValues,
  removeClass: string,
  onUploading: (uploading: boolean) => void
): IPromptField[] {
  let fields: IPromptField[];
  if (target === 'class') {
    fields = classFields(removeClass, onUploading);
  } else if (target.startsWith('archetype:')) {
    const [name, description] = archetypeFields();
    fields = [
      name,
      imageField('image', 'Imagem do arquétipo', 'landscape', onUploading),
      line('tagline', 'Citação'),
      line('roles', 'Papéis (separados por vírgula)'),
      description,
    ];
  } else {
    const [name, description] = featureFields().filter(
      (f) => f.name !== 'level'
    );
    fields = [name, line('summary', 'Resumo mecânico'), description];
  }
  // Required only where there is something to lose: a piece that never had the
  // value must not block the other fields.
  return fields.map((field) => ({
    ...field,
    initialValue: values[field.name] ?? '',
    required:
      !field.render &&
      !!values[field.name] &&
      !!fieldSpec({ target, field: field.name })?.required,
  }));
}
