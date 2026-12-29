'use client';

import type { ISummon } from '@/db/summons/summon';
import { USE_LABELS, usesOf } from '@/lib/summon/uses';
import { useCssHandles } from '@/hooks/useCssHandles';
import { plural } from '@/lib/plural';
import type { ISummonDocWarning } from '@/lib/summonDoc/types';
import SummonImportReportHandles from './handles';

interface IProps {
  summon: ISummon;
  warnings: ISummonDocWarning[];
  /** Name of the species the sheet updates; absent for a new one. */
  registered?: string;
  published: boolean;
  /** Why this screen cannot take the sheet. */
  refused?: string;
  /** The list of species has not arrived yet. */
  waiting: boolean;
  /** The species has a tab with changes of its own. */
  unsaved: boolean;
  onOpen: () => void;
}

/** What was read: the species, its counts and what stayed out. */
const Report = ({
  summon,
  warnings,
  registered,
  published,
  refused,
  waiting,
  unsaved,
  onOpen,
}: IProps) => {
  const handles = useCssHandles(SummonImportReportHandles);
  const count = plural(warnings.length, 'aviso', 'avisos');
  const animal = usesOf(summon).includes('animal');
  const hidden = summon.forms.filter((f) => f.hidden).length;
  const foods = (['accepted', 'preferred', 'unsuitable'] as const).reduce(
    (total, key) => total + (summon.diet?.[key]?.length ?? 0),
    0
  );
  const status = !registered
    ? 'Nova: entra como rascunho'
    : `Atualiza “${registered}” (continua ${published ? 'publicada' : 'rascunho'})`;

  return (
    <div className={handles.summonImportReport}>
      <dl className={handles.summonImportSummary}>
        <div>
          <dt>Espécie</dt>
          <dd>{summon.name}</dd>
        </div>
        <div>
          <dt>Situação</dt>
          <dd>{waiting ? 'Conferindo o cadastro…' : status}</dd>
        </div>
        {animal && (
          <div>
            <dt>Cadastro</dt>
            <dd>
              {usesOf(summon)
                .map((use) => USE_LABELS[use])
                .join(' e ')}
            </dd>
          </div>
        )}
        <div>
          <dt>Formas</dt>
          <dd>
            {summon.forms.length}
            {hidden > 0 && ` (${plural(hidden, 'oculta', 'ocultas')})`}
          </dd>
        </div>
        <div>
          <dt>Habilidades</dt>
          <dd>{summon.powers.length}</dd>
        </div>
        {animal && (
          <>
            <div>
              <dt>Alimentos</dt>
              <dd>{foods}</dd>
            </div>
            <div>
              <dt>Drops</dt>
              <dd>{summon.drops?.length ?? 0}</dd>
            </div>
            <div>
              <dt>Produção em vida</dt>
              <dd>{summon.products?.length ?? 0}</dd>
            </div>
          </>
        )}
        {(!animal || summon.levels.length > 0) && (
          <div>
            <dt>Níveis</dt>
            <dd>{summon.levels.length}</dd>
          </div>
        )}
        <div>
          <dt>Avisos</dt>
          <dd>{warnings.length}</dd>
        </div>
      </dl>

      {refused && (
        <p className={handles.summonImportBlocked} role="alert">
          {refused}
        </p>
      )}
      {unsaved && (
        <p className={handles.summonImportBlocked} role="alert">
          A aba de “{registered}” tem alterações não salvas. Salve ou feche essa
          aba antes de importar.
        </p>
      )}
      <button
        type="button"
        className={handles.summonImportOpen}
        disabled={waiting || unsaved || !!refused}
        onClick={onOpen}
      >
        Abrir no formulário
      </button>

      {warnings.length > 0 && (
        <>
          <h3 className={handles.summonImportWarningsTitle}>
            {count} para conferir
          </h3>
          <ul className={handles.summonImportWarnings}>
            {warnings.map((warning) => (
              <li key={`${warning.section}\n${warning.message}`}>
                <span className={handles.summonImportWhere}>
                  {warning.section}
                </span>
                <p>{warning.message}</p>
                {warning.text && (
                  <p className={handles.summonImportText}>{warning.text}</p>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
};

export default Report;
