import type { SVGProps } from 'react';

/** Wooden card box, lid open: a painted prop, so its colours are fixed. */
const DeckBoxIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 330 250" aria-hidden="true" {...props}>
    <path d="M40 96h250l18 118H22z" fill="#5a3d26" />
    <path d="M22 214h286v18H22z" fill="#3e2917" />
    <path d="M40 96h250l3 18H37z" fill="#1f1610" />
    <path d="M56 106h218l2 12H54z" fill="#eee0cb" />
    <path
      d="M58 101h214M57 106h216M56 111h218"
      stroke="#c5ad84"
      strokeWidth="2"
    />
    <path d="M56 22h218l16 72H40z" fill="#7d5730" />
    <path d="M68 32h194l12 52H56z" fill="#6d4d31" />
    <path d="M165 36l14 22-14 22-14-22z" fill="#a98557" />
    <path d="M36 118h258l14 96H22z" fill="#6d4d31" />
    <path d="M36 118h258l1 5H35z" fill="#c4965a" />
    <path d="M84 118h16l-6 96H76zM230 118h16l8 96h-18z" fill="#a98557" />
    <circle cx="165" cy="160" r="25" fill="#8c2f22" />
    <path d="M165 145l10 15-10 15-10-15z" fill="#f2d6a1" />
  </svg>
);

export default DeckBoxIcon;
