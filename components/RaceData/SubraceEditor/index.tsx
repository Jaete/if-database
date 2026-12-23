'use client';

import { useState } from 'react';
import type { IEvolution, IRaceImage } from '@/db/races/race.d';
import { classSlug } from '@/db/l10n/classes';
import { useCssHandles } from '@/hooks/useCssHandles';
import { TrashIcon } from '../../Icons';
import ImageField from '../../ImageField';
import RaceField from '../../RaceField';
import RaceFieldHandles from '../../RaceField/handles';
import RaceIconButton from '../../RaceIconButton';
import RaceModal from '../../RaceModal';
import ImageEditor from '../ImageEditor';
import SubraceEditorHandles from './handles';
// The URL input of ImageField borrows the prompt input style.
import '@/styles/components/promptModal.scss';

interface IProps {
  /** `null`: sub-raça (ou evolução) nova. */
  sub: IEvolution | null;
  /** Evolução racial: no lugar do grupo, a raça de origem. */
  evolution?: boolean;
  /** Arte 2.0 (placa no pé): o foco padrão é 50% 35%. */
  plate?: boolean;
  /** Os grupos que a raça já usa (ou as origens, na evolução), para sugerir. */
  groups: string[];
  /** Endereços das outras sub-raças, para o novo não colidir. */
  takenSlugs: string[];
  error: string | null;
  onSave: (sub: IEvolution) => Promise<boolean>;
  onDelete?: () => void;
  onClose: () => void;
}

/** Nome, grupo e arte de uma sub-raça; traços e crônica ficam no painel. */
const SubraceEditor = ({
  sub,
  evolution,
  plate,
  groups,
  takenSlugs,
  error,
  onSave,
  onDelete,
  onClose,
}: IProps) => {
  const handles = useCssHandles(SubraceEditorHandles);
  const fld = useCssHandles(RaceFieldHandles);
  const [name, setName] = useState(sub?.name ?? '');
  const [group, setGroup] = useState(
    (evolution ? sub?.origin : sub?.group) ?? ''
  );
  const [images, setImages] = useState<IRaceImage[]>(
    sub?.image ? [sub.image] : []
  );
  const [crest, setCrest] = useState(sub?.crest ?? '');
  const [missing, setMissing] = useState(false);

  const save = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setMissing(true);
      return Promise.resolve(false);
    }
    let slug = sub?.slug ?? classSlug(trimmed);
    if (!sub) {
      const base = slug || 'sub-raca';
      slug = base;
      for (let n = 2; takenSlugs.includes(slug); n++) slug = `${base}-${n}`;
    }
    const image = images.find((i) => i.url);
    const next: IEvolution = {
      ...sub,
      name: trimmed,
      slug,
      traits: sub?.traits ?? [],
    };
    // O PUT substitui a sub-raça inteira: um campo apagado precisa sumir.
    const key = evolution ? 'origin' : 'group';
    if (group.trim()) next[key] = group.trim();
    else delete next[key];
    if (!evolution && crest.trim()) next.crest = crest.trim();
    else delete next.crest;
    if (image) {
      next.image =
        image.focus && (plate || image.focus !== '50% 50%')
          ? { url: image.url, focus: image.focus }
          : { url: image.url };
    } else {
      delete next.image;
    }
    return onSave(next);
  };

  return (
    <RaceModal
      title={
        sub
          ? evolution
            ? 'Nome, origem e arte'
            : 'Nome, grupo e arte'
          : evolution
            ? 'Nova evolução'
            : 'Nova sub-raça'
      }
      wide
      onClose={onClose}
      error={
        error ??
        (missing
          ? `Dê um nome à ${evolution ? 'evolução' : 'sub-raça'}.`
          : null)
      }
      onSave={save}
      onDelete={onDelete}
      deleteLabel={evolution ? 'Excluir evolução' : 'Excluir sub-raça'}
    >
      <div className={handles.raceSubEdGrid}>
        <RaceField
          label="Nome"
          value={name}
          onChange={setName}
          placeholder={evolution ? 'Ex.: Elfo Estelar' : 'Ex.: Yokai Lupinos'}
          hint={
            sub
              ? `Endereço: ${evolution ? '' : '?sub='}${sub.slug}`
              : 'O endereço é gerado do nome.'
          }
          autoFocus
        />
        <RaceField
          label={evolution ? 'Raça de origem' : 'Grupo'}
          value={group}
          onChange={setGroup}
          list="race-group-list"
          placeholder={
            groups.length
              ? 'Escolha ou digite'
              : evolution
                ? 'Sem origem'
                : 'Sem grupo'
          }
          hint={
            evolution
              ? 'A raça ou sub-raça da qual esta evolução parte.'
              : 'Só quando a raça divide as sub-raças em grupos (como os Yokais). Vazio = sem grupo.'
          }
        />
        <datalist id="race-group-list">
          {groups.map((g) => (
            <option key={g} value={g} />
          ))}
        </datalist>
      </div>
      {!evolution && (
        <fieldset className={fld.raceFieldset}>
          <legend>Ícone do brasão</legend>
          <ImageField
            value={crest}
            onChange={setCrest}
            aspect="square"
            hint="Aparece nos losangos de quem tem esta sub-raça. Use uma imagem quadrada com o assunto no centro: os cantos são cortados. Sem ícone, vale o da raça."
          />
          {crest && (
            <span>
              <RaceIconButton
                small
                danger
                label="Remover ícone"
                icon={<TrashIcon />}
                onClick={() => setCrest('')}
              />
            </span>
          )}
        </fieldset>
      )}
      <fieldset className={fld.raceFieldset}>
        <legend>Imagem</legend>
        <small className={fld.raceFldHint}>
          Sem imagem própria, o painel usa a capa da raça, apagada e num tom
          próprio.
        </small>
        <ImageEditor
          items={images}
          onChange={setImages}
          max={1}
          plate={plate}
          name={name || (evolution ? 'Evolução' : 'Sub-raça')}
        />
      </fieldset>
      {!sub && (
        <p className={fld.raceFldHint}>
          Informações, habilidades e texto são editados no painel depois de
          criar.{evolution ? '' : ' Tudo começa herdando da raça.'}
        </p>
      )}
    </RaceModal>
  );
};

export default SubraceEditor;
