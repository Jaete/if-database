import type { Document } from 'mongoose';

export interface IAlertPairing extends Document {
  codeHash: string;
  forumUserId: number;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}
