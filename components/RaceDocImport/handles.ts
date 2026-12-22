// Prefixo `raceDoc*`: useCssHandles não escopa nada, e os filhos usam o mesmo
// prefixo no mesmo SCSS (os nomes repetidos entre filhos são a mesma classe).
const RaceDocImportHandles = [
  'raceDocImport',
  'raceDocBar',
  'raceDocBarIn',
  'raceDocBarBack',
  'raceDocBarTitle',
  'raceDocSteps',
  'raceDocSr',
  'raceDocPage',
  'raceDocHead',
  'raceDocPreviewFrame',
  'raceDocPreviewBar',
  'raceDocCheck',
  'raceDocCheckSide',
  'raceDocBlocked',
] as const;

export default RaceDocImportHandles;
