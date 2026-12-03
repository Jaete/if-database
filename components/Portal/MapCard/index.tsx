'use client';

import type { IPortalDetail, IPortalMap } from '@/db/portal/portal';

import { useCssHandles } from '@/hooks/useCssHandles';
import { resolvePortalHref } from '@/lib/portalView';

import PortalMapCardHandles from './handles';

interface IProps {
  map: IPortalMap;
  forumOrigin: string;
  onSelect: (detail: IPortalDetail) => void;
}

const MapCard = ({ map, forumOrigin, onSelect }: IProps) => {
  const handles = useCssHandles(PortalMapCardHandles);
  const link = resolvePortalHref(map.action.href, forumOrigin);

  return (
    <aside className={handles.portalMap} aria-labelledby="map-title">
      <p className={handles.portalMapEyebrow}>{map.eyebrow}</p>
      <h2 id="map-title" className={handles.portalMapTitle}>
        {map.title}
      </h2>
      <ul className={handles.portalMapList}>
        {map.items.map((item, index) => (
          <li key={`${index}-${item}`} className={handles.portalMapItem}>
            {item}
          </li>
        ))}
      </ul>
      {link.kind === 'pending' ? (
        <button
          type="button"
          className={handles.portalMapLink}
          onClick={() =>
            onSelect({
              label: map.eyebrow,
              title: map.action.label,
              copy: 'Este link ainda não foi cadastrado.',
            })
          }
        >
          {map.action.label}
        </button>
      ) : (
        <a
          className={handles.portalMapLink}
          href={link.href}
          {...(link.kind !== 'anchor' && {
            target: link.target,
            rel: link.rel,
          })}
        >
          {map.action.label}
        </a>
      )}
      <span className={handles.portalMapWax} aria-hidden="true">
        ✧
      </span>
    </aside>
  );
};

export default MapCard;
