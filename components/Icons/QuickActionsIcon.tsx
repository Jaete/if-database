import { SVGProps } from 'react';

const QuickActionsIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    {...props}
  >
    <path d="M12 1l4.6 4.6L12 10.2 7.4 5.6zM12 13.8l4.6 4.6L12 23l-4.6-4.6zM5.6 7.4l4.6 4.6-4.6 4.6L1 12zM18.4 7.4L23 12l-4.6 4.6-4.6-4.6z" />
  </svg>
);

export default QuickActionsIcon;
