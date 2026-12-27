'use client';

import { useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { LockIcon } from '../../../Icons';
import ImageField from '../../../ImageField';
import LevelUpDetail from '../../LevelUpDetail';
import LevelUpViewHandles from '../../LevelUpView/handles';
import CreationViewHandles from '../handles';
import { useStep } from '../useStep';

const FIELDS = [
  { key: 'name', label: 'Nome do personagem', required: true },
  { key: 'subtitle', label: 'Epíteto', hint: 'A frase sob o nome.' },
  { key: 'gender', label: 'Gênero' },
  { key: 'age', label: 'Idade' },
  { key: 'height', label: 'Altura' },
] as const;

const SEXES = [
  ['F', 'Feminino'],
  ['M', 'Masculino'],
] as const;

/** Nome e retrato. O resto da identidade sai da raça e da classe. */
const IdentityStep = () => {
  const lu = useCssHandles(LevelUpViewHandles);
  const handles = useCssHandles(CreationViewHandles);
  const { creation, data, player } = useStep();
  const { required, roll, sexLocked } = data.origin;
  const sex = (player as { sex?: string }).sex;
  // Cada campo é do usuário enquanto digita: o rascunho do servidor só volta
  // depois, e sobrescrever a digitação a cada resposta faria o cursor pular.
  const [local, setLocal] = useState<Record<string, string>>({});
  const read = (key: string) =>
    local[key] ?? String((player as Record<string, unknown>)[key] ?? '');

  const write = (key: string, value: string) => {
    setLocal((prev) => ({ ...prev, [key]: value }));
    creation.patch({ fields: { [key]: value } });
  };

  const field = (f: {
    key: string;
    label: string;
    required?: boolean;
    hint?: string;
  }) => (
    <label key={f.key} className={handles.crField}>
      <span>
        {f.label}
        {f.required ? ' *' : ''}
      </span>
      <input
        className={handles.crInput}
        value={read(f.key)}
        maxLength={120}
        disabled={!creation.canEdit}
        onChange={(e) => write(f.key, e.target.value)}
      />
      {f.hint && <small className={handles.crHint}>{f.hint}</small>}
    </label>
  );

  const sexHint = !roll
    ? 'Entra na rolagem de origem, no próximo passo, e trava depois dela.'
    : sexLocked
      ? `Travado: a origem já foi rolada em ${new Date(roll.at).toLocaleString(
          'pt-BR',
          {
            timeZone: 'America/Sao_Paulo',
            dateStyle: 'short',
            timeStyle: 'short',
          }
        )}. Se estiver errado, peça a correção à staff.`
      : 'A staff corrige aqui. Isso não refaz a rolagem de origem nem abre a oferta de evolução.';

  return (
    <div className={lu.luContent}>
      <div className={lu.luPane}>
        <div className={lu.luPaneHead}>
          <h3>Identidade</h3>
          <p>
            {required ? (
              <>
                Só o <b>nome</b> e o <b>sexo</b> são obrigatórios. Cada campo é
                salvo sozinho.
              </>
            ) : (
              <>
                Só o <b>nome</b> é obrigatório. Cada campo é salvo sozinho.
              </>
            )}
          </p>
        </div>
        {field(FIELDS[0])}
        {required && (
          <div className={handles.crField}>
            <span id="cr-sex-label">Sexo *</span>
            <div
              className={handles.crSexOpts}
              role="radiogroup"
              aria-labelledby="cr-sex-label"
            >
              {SEXES.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  className={handles.crPickBtn}
                  aria-checked={sex === value}
                  disabled={!creation.canEdit || sexLocked}
                  onClick={() => creation.patch({ fields: { sex: value } })}
                >
                  {sexLocked && sex === value && (
                    <LockIcon width={11} height={11} />
                  )}
                  {label}
                </button>
              ))}
            </div>
            <small className={handles.crHint}>{sexHint}</small>
          </div>
        )}
        {FIELDS.slice(1).map((f) =>
          field(
            required && f.key === 'gender'
              ? {
                  ...f,
                  hint: 'Como a personagem se identifica. Texto livre, não muda a rolagem.',
                }
              : f
          )
        )}
        {required &&
          field({
            key: 'kingdom',
            label: 'Reino',
            hint: 'Opcional. Onde a personagem está hoje, que pode não ser onde ela nasceu.',
          })}
        <div className={handles.crField}>
          <span>Retrato (recomendado)</span>
          <ImageField
            value={read('image')}
            onChange={(url) => write('image', url)}
            hint="Envie um arquivo de imagem (links externos não são aceitos)."
          />
        </div>
      </div>
      <LevelUpDetail
        kind="Identidade"
        title={read('name') || 'Sem nome ainda'}
        body="O nome define o endereço da ficha no app. A etiqueta do fórum não muda: ela usa o código da ficha."
      />
    </div>
  );
};

export default IdentityStep;
