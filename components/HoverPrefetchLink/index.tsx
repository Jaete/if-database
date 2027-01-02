'use client';

import { useState, type ComponentProps } from 'react';
import Link from 'next/link';

type IProps = Omit<ComponentProps<typeof Link>, 'prefetch'>;

/**
 * A link that fetches the whole page once the pointer or the focus reaches it:
 * for long lists of dynamic pages, where prefetching every one is waste.
 */
const HoverPrefetchLink = (props: IProps) => {
  const [armed, setArmed] = useState(false);
  const arm = () => setArmed(true);

  return (
    <Link
      {...props}
      prefetch={armed}
      onPointerEnter={arm}
      onFocus={arm}
      onTouchStart={arm}
    />
  );
};

export default HoverPrefetchLink;
