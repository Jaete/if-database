import type { IPortalContent } from '../db/portal/portal';
import { uploadedImageId } from './imageUrl';

/** Every uploaded image the content cites: id → the paths that cite it. */
export function collectPortalImageIds(
  content: IPortalContent
): Map<string, string[]> {
  const found = new Map<string, string[]>();
  const walk = (value: unknown, path: string) => {
    if (typeof value === 'string') {
      const id = uploadedImageId(value);
      if (id) found.set(id, [...(found.get(id) ?? []), path]);
    } else if (Array.isArray(value)) {
      value.forEach((item, index) => walk(item, `${path}[${index}]`));
    } else if (typeof value === 'object' && value !== null) {
      for (const [key, inner] of Object.entries(value)) {
        walk(inner, path ? `${path}.${key}` : key);
      }
    }
  };
  walk(content, '');
  return found;
}
