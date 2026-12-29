'use client';

import type { IKitActivation } from '@/db/classes/classKit.d';
import type { ISummonUsage } from '@/db/summons/summon';
import { useCssHandles } from '@/hooks/useCssHandles';
import ActivationFields from '../../ActivationFields';
import { put } from '../draft';
import ActivationsHandles from './handles';

interface IProps {
  value: ISummonUsage;
  path: string;
  onChange: (next: ISummonUsage) => void;
}

/** An emptied list stays as []: none at all is a choice. */
const Activations = ({ value, path, onChange }: IProps) => {
  const handles = useCssHandles(ActivationsHandles);
  return (
    <div className={handles.smfActivations} data-path={`${path}.activations`}>
      <ActivationFields
        basic
        draft={{
          activations: value.activations ?? [],
          mode: value.activationMode ?? '',
          variesBy: null,
          feature: false,
        }}
        onChange={(next) => {
          let usage = value;
          if (next.activations) {
            usage = put(
              usage,
              'activations',
              next.activations as IKitActivation[]
            );
          }
          if (next.mode !== undefined) {
            usage = put(usage, 'activationMode', next.mode || undefined);
          }
          onChange(usage);
        }}
      />
    </div>
  );
};

export default Activations;
