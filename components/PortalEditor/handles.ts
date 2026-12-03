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
  'portalEditorMain',
  'portalEditorMobileTop',
  'portalEditorSectionButton',
  'portalEditorSectionButtonLabel',
  'portalEditorToast',
  'portalEditorSheetList',
  'portalEditorButton',
  'portalEditorSrOnly',
  'portalEditorNote',
  'portalEditorPill',
  'portalEditorDiffWrap',
  'portalEditorDiff',
  'portalEditorDiffActions',
] as const;

export default PortalEditorHandles;
