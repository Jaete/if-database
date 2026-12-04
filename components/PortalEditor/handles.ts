// Shared by the panel and its nested parts; one stylesheet covers them all
// (styles/components/portalEditor.scss). The `portalEditor` prefix keeps these
// clear of the public portal's `portal*` handles.
const PortalEditorHandles = [
  'portalEditor',
  'portalEditorHead',
  'portalEditorTitle',
  'portalEditorLead',
  'portalEditorWho',
  'portalEditorAvatar',
  'portalEditorShell',
  'portalEditorSide',
  'portalEditorCenter',
  'portalEditorMobileTop',
  'portalEditorSectionButton',
  'portalEditorSectionButtonLabel',
  'portalEditorSheetList',
  'portalEditorSheetItem',
  'portalEditorBadge',
  'portalEditorButton',
  'portalEditorSrOnly',
  'portalEditorNote',
  'portalEditorPill',
  'portalEditorDiffWrap',
  'portalEditorDiff',
  'portalEditorDiffActions',
  'portalEditorDragGhost',
  'portalEditorDragGhostName',
  'portalEditorDragGhostHint',
] as const;

export default PortalEditorHandles;
