'use client';

import type { TBuilderPart } from '@/lib/hybrid/builder';
import HybridBuilder from '../../HybridBuilder';
import { useCreationHybridAdapter } from './useCreationHybridAdapter';

interface IProps {
  part: TBuilderPart;
  onPart: (part: TBuilderPart) => void;
}

const CreationBuilder = ({ part, onPart }: IProps) => {
  const adapter = useCreationHybridAdapter();
  return <HybridBuilder adapter={adapter} part={part} onPart={onPart} />;
};

export default CreationBuilder;
