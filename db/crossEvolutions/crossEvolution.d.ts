import type { Document } from 'mongoose';
import type { ICrossEvolution } from '../../lib/crossEvolution';

export default interface ICrossEvolutionDoc extends ICrossEvolution, Document {}
