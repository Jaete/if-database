'use client';

import type { IArchetypeChoice, IClassChoice } from '@/lib/catalogChoice';
import type { IClassView } from '@/lib/classView/types';
import ChoiceStrip from '../ClassData/ChoiceStrip';
import ClassScreen from '../ClassScreen';
import type { IScreenSheet } from '../ClassScreen/types';

interface IProps {
  view: IClassView;
  /** `_id` of the stored class, what a sheet keeps. */
  classId?: string;
  choice?: IClassChoice | IArchetypeChoice;
  sheets?: IScreenSheet[];
  basePath?: string;
  compact?: boolean;
  onBack: () => void;
}

/**
 * An edition 2 class opened over a picker: the view alone, since there are no
 * stored sections to edit, plus the choice strip.
 */
const ClassViewLayer = ({
  view,
  classId,
  choice,
  sheets,
  basePath,
  compact,
  onBack,
}: IProps) => (
  <ClassScreen
    view={view}
    choice={choice}
    sheets={sheets}
    basePath={basePath}
    compact={compact}
    onBack={onBack}
    strip={
      choice
        ? (openArchetypes) => (
            <ChoiceStrip
              characterClass={{
                ...view.header,
                _id: classId,
                archetypes: view.archetypes.map((a) => ({
                  slug: a.id,
                  name: a.name,
                })),
              }}
              choice={choice}
              onOpenArchetypes={openArchetypes}
            />
          )
        : undefined
    }
  />
);

export default ClassViewLayer;
