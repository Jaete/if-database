'use client';

import type { ReactNode } from 'react';
import type { IFeatureTable } from '@/db/classes/class.d';
import { useCssHandles } from '@/hooks/useCssHandles';
import GameText from '../GameText';
import DescriptionHandles from './handles';
import '@/styles/components/classDescription.scss';

interface IProps {
  text?: string;
  tables?: IFeatureTable[];
  /** Turns a run of text into nodes (links between abilities). */
  renderText?: (text: string) => ReactNode;
  staff?: boolean;
}

/** `GameText` with the reading typography of class descriptions. */
const ClassDescription = (props: IProps) => {
  const handles = useCssHandles(DescriptionHandles);
  return <GameText {...props} className={handles.clsDesc} />;
};

export default ClassDescription;
