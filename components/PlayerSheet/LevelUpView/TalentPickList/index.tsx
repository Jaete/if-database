'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import type { IPlanTalent } from '@/lib/levelUp';
import LevelUpChoice from '../../LevelUpChoice';
import LevelUpPill from '../../LevelUpPill';
import LevelUpViewHandles from '../handles';

interface IProps {
  list: IPlanTalent[];
  className: string;
  selectedKey: string | null;
  label: string;
  onHover: (key: string) => void;
  onSelect: (key: string) => void;
  /** The staff justified it: locked ones can be taken. */
  overridable?: boolean;
}

/** A lista de talentos para escolher um: os travados aparecem com o motivo. */
const TalentPickList = ({
  list,
  className,
  selectedKey,
  label,
  onHover,
  onSelect,
  overridable,
}: IProps) => {
  const handles = useCssHandles(LevelUpViewHandles);
  return (
    <>
      <div className={handles.luFilterRow}>
        <span className={handles.luCounter}>
          <b>{list.filter((t) => t.ok).length}</b> disponíveis ·{' '}
          {list.filter((t) => !t.ok).length} com requisito pendente
        </span>
      </div>
      <div className={handles.luChoices} role="radiogroup" aria-label={label}>
        {list.map((t) => (
          <LevelUpChoice
            key={t.key}
            name={t.name}
            description={t.description}
            selected={selectedKey === t.key}
            locked={!t.ok && !overridable}
            tags={
              <LevelUpPill tone={t.scope === 'general' ? 'muted' : 'gold'}>
                {t.scope === 'general' ? 'geral' : className.toLowerCase()}
              </LevelUpPill>
            }
            requirement={t.ok ? undefined : t.missing.join(', ')}
            onHover={() => onHover(t.key)}
            onSelect={() => onSelect(t.key)}
          />
        ))}
      </div>
    </>
  );
};

export default TalentPickList;
