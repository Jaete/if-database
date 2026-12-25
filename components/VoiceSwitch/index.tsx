'use client';

import { useSyncExternalStore } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import {
  getServerVoicePref,
  getVoicePref,
  setVoicePref,
  subscribeVoicePref,
} from '@/lib/diceGame/voicePref';
import { VoiceHornIcon } from '../Icons';
import VoiceSwitchHandles from './handles';
import '@/styles/components/voiceSwitch.scss';

/** The rivals' voice switch, beside the music box. Balloons are not affected. */
const VoiceSwitch = () => {
  const handles = useCssHandles(VoiceSwitchHandles);
  const on = useSyncExternalStore(
    subscribeVoicePref,
    getVoicePref,
    getServerVoicePref
  );

  return (
    <button
      type="button"
      className={`${handles.voiceSwitch}${
        on ? ` ${applyModifiers(handles.voiceSwitch, 'on')}` : ''
      }`}
      aria-label="Vozes dos rivais"
      aria-pressed={on}
      title={on ? 'Calar os rivais' : 'Deixar os rivais falarem'}
      onClick={() => setVoicePref(!on)}
    >
      <VoiceHornIcon className={handles.voiceSwitchArt} />
    </button>
  );
};

export default VoiceSwitch;
