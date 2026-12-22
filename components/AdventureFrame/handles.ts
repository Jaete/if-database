// Handles of the frame shared by the adventure screens that open in the
// forum's modal (Finalizar, Dar XP, Dar item): the bar, the page, the cards,
// the side receipt and the small numeric field. Imported by those screens'
// parts for the classes they put inside the frame.
const AdventureFrameHandles = [
  'adventureFrame',
  'adventureFrameBar',
  'adventureFrameBarFor',
  'adventureFrameBarEsc',
  'adventureFramePage',
  'adventureFrameBody',
  'adventureFrameMain',
  'adventureFrameReceipt',
  'adventureFrameReceiptIn',
  'adventureFrameTotal',
  'adventureFrameSummary',
  'adventureFrameFoot',
  'adventureFrameFootBtns',
  'adventureFrameFootHint',
  'adventureFrameCard',
  'adventureFrameCardTitle',
  'adventureFrameActions',
  'adventureFrameHero',
  'adventureFrameMeta',
  'adventureFrameSeal',
  'adventureFrameNote',
  'adventureFrameError',
  'adventureFrameSkeleton',
  'adventureFrameStatus',
  'adventureFrameSpin',
  'adventureFrameNum',
  'adventureFrameNumInput',
  'adventureFrameFieldError',
] as const;

export default AdventureFrameHandles;
