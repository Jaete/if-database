'use client';

import { useState } from 'react';
import type { IRaceImage } from '@/db/races/race.d';
import { useCssHandles } from '@/hooks/useCssHandles';
import { TrashIcon } from '../../Icons';
import ImageField from '../../ImageField';
import RaceField from '../../RaceField';
import RaceFieldHandles from '../../RaceField/handles';
import RaceIconButton from '../../RaceIconButton';
import RaceModal from '../../RaceModal';
import ImageEditor from '../ImageEditor';
import type { IRaceView } from '../types';
// The URL input of ImageField borrows the prompt input style.
import '@/styles/components/promptModal.scss';

interface IProps {
  race: IRaceView;
  error: string | null;
  onSave: (
    patch: Pick<IRaceView, 'name' | 'unique' | 'images' | 'crest' | 'sourceUrl'>
  ) => Promise<boolean>;
  onClose: () => void;
}

/** Nome, selo "Raça única", tópico de origem, ícone do brasão e as imagens. */
const IdentityEditor = ({ race, error, onSave, onClose }: IProps) => {
  const fld = useCssHandles(RaceFieldHandles);
  const [name, setName] = useState(race.name);
  const [sourceUrl, setSourceUrl] = useState(race.sourceUrl ?? '');
  const [unique, setUnique] = useState(race.unique);
  const [images, setImages] = useState<IRaceImage[]>(race.images);
  const [crest, setCrest] = useState(race.crest ?? '');
  const [missing, setMissing] = useState(false);

  const save = () => {
    if (!name.trim()) {
      setMissing(true);
      return Promise.resolve(false);
    }
    return onSave({
      name: name.trim(),
      unique,
      sourceUrl: sourceUrl.trim(),
      crest: crest.trim() || undefined,
      images: images
        .filter((image) => image.url)
        .map((image) =>
          image.focus && (race.managed || image.focus !== '50% 50%')
            ? { url: image.url, focus: image.focus }
            : { url: image.url }
        ),
    });
  };

  return (
    <RaceModal
      title="Nome, selo e arte"
      wide
      onClose={onClose}
      error={error ?? (missing ? 'Dê um nome à raça.' : null)}
      onSave={save}
    >
      <RaceField
        label="Nome"
        value={name}
        onChange={setName}
        hint={`Endereço: /races/${race.slug} (não muda ao renomear)`}
        autoFocus
      />
      <RaceField
        label="Tópico de origem"
        type="url"
        value={sourceUrl}
        onChange={setSourceUrl}
        placeholder="https://isekaifantasy.forumbrasil.net/t…"
        hint="Usado pelo “Reimportar do fórum”."
      />
      <label className={fld.raceChk}>
        <input
          type="checkbox"
          checked={unique}
          onChange={(e) => setUnique(e.target.checked)}
        />
        <span>
          <b>Raça única</b>
          <small>
            Só um personagem pode ter esta raça. Aparece como selo no card e no
            topo.
          </small>
        </span>
      </label>
      <fieldset className={fld.raceFieldset}>
        <legend>Ícone do brasão</legend>
        <ImageField
          value={crest}
          onChange={setCrest}
          aspect="square"
          hint="Aparece nos losangos da raça. Use uma imagem quadrada com o assunto no centro: os cantos são cortados. Sem ícone, fica a inicial."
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
      <fieldset className={fld.raceFieldset}>
        <legend>Imagens · a primeira é a capa</legend>
        <ImageEditor
          items={images}
          onChange={setImages}
          name={name}
          plate={race.managed}
        />
      </fieldset>
    </RaceModal>
  );
};

export default IdentityEditor;
