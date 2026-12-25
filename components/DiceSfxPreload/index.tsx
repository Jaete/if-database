'use client';

import { useEffect } from 'react';
import { loadDiceSfx } from '@/lib/diceGame/audio';
import type { TDiceSfxUrls } from '@/lib/diceGame/sfxFiles';
import { setDiceVoices } from '@/lib/diceGame/voiceAudio';
import type { TDiceVoices } from '@/lib/diceGame/voices';

interface IProps {
  files: TDiceSfxUrls;
  voices: TDiceVoices;
}

/** Decodes the dice effect files before the first throw needs them. */
const DiceSfxPreload = ({ files, voices }: IProps) => {
  useEffect(() => loadDiceSfx(files), [files]);
  useEffect(() => setDiceVoices(voices), [voices]);

  return null;
};

export default DiceSfxPreload;
