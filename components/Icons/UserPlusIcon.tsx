import { SVGProps } from 'react';

/** Pessoa com sinal de mais (registrar). Font Awesome Free 6.5.1 `fa-user-plus` (CC BY 4.0, fontawesome.com/license/free). */
const UserPlusIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg
    width="25"
    height="20"
    viewBox="0 0 640 512"
    fill="currentColor"
    aria-hidden="true"
    {...props}
  >
    <path d="M96 128a128 128 0 1 1 256 0A128 128 0 1 1 96 128zM0 482.3C0 383.8 79.8 304 178.3 304h91.4C368.2 304 448 383.8 448 482.3c0 16.4-13.3 29.7-29.7 29.7H29.7C13.3 512 0 498.7 0 482.3zM504 312V248H440c-13.3 0-24-10.7-24-24s10.7-24 24-24h64V136c0-13.3 10.7-24 24-24s24 10.7 24 24v64h64c13.3 0 24 10.7 24 24s-10.7 24-24 24H552v64c0 13.3-10.7 24-24 24s-24-10.7-24-24z" />
  </svg>
);

export default UserPlusIcon;
