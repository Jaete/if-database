/**
 * `luChoices`, `luFreeLabel` e `luFreeInput` são os da subida de nível (a mesma
 * grade de cartas e o mesmo campo): o `useCssHandles` deste projeto é identidade,
 * então declarar o nome aqui rende a mesma classe global.
 */
const PendingGrantPickHandles = [
  'pendingPickBody',
  'pendingPickHint',
  'pendingPickReasons',
  'pendingPickError',
  'pendingPickActions',
  'luChoices',
  'luFreeLabel',
  'luFreeInput',
] as const;

export default PendingGrantPickHandles;
