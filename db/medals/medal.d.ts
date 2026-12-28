export default interface IMedal {
  title: string;
  description: string;
  /** `/api/images/<id>`, an https link (import) or the default icon. */
  icon: string;
  createdBy: string;
  createdByForumUserId?: number;
  createdAt: Date;
  updatedAt: Date;
}
