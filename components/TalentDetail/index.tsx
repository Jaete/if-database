'use client';

import type ITalentDoc from '@/db/talents/talent.d';
import { TALENT_FIELDS } from '@/db/l10n/talents';
import { useCssHandles } from '@/hooks/useCssHandles';
import { compendiumFacts } from '@/lib/compendiumDoc';
import Modal from '../Modal';
import TalentDetailHandles from './handles';
import '@/styles/components/talentDetail.scss';

interface IProps {
  talent: ITalentDoc;
  onClose: () => void;
}

/** A talent read whole, for who does not edit it. */
const TalentDetail = ({ talent, onClose }: IProps) => {
  const handles = useCssHandles(TalentDetailHandles);
  const fields = [
    ...compendiumFacts('talents', talent),
    ...TALENT_FIELDS.flatMap((field) => {
      const value = talent[field.name] as string | undefined;
      return value ? [{ label: field.label, value }] : [];
    }),
  ];

  return (
    <Modal isOpen onClose={onClose} title={talent.name}>
      <div className={handles.talentDetail}>
        {talent.summary && (
          <p className={handles.talentDetailSummary}>{talent.summary}</p>
        )}
        <dl className={handles.talentDetailFields}>
          {fields.map((field) => (
            <div key={field.label} className={handles.talentDetailField}>
              <dt className={handles.talentDetailTerm}>{field.label}</dt>
              <dd className={handles.talentDetailValue}>{field.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Modal>
  );
};

export default TalentDetail;
