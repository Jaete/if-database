/**
 * `luChoices` e `luFree*` são os da subida de nível (a mesma grade de cartas e o
 * mesmo campo de texto livre): o `useCssHandles` deste projeto é identidade,
 * então declarar o nome aqui rende a mesma classe global.
 */
const PendingFeaturePickHandles = [
  'pendingPickBody',
  'pendingPickHint',
  'pendingPickError',
  'pendingPickActions',
  'luChoices',
  'luFreeRow',
  'luFreeLabel',
  'luFreeInput',
  'luFreeAdd',
  'luFreeChips',
  'luFreeChip',
] as const;

export default PendingFeaturePickHandles;
