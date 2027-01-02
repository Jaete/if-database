/**
 * URLs de imagem enviadas pelo app. Gravamos o caminho relativo, e não uma URL
 * absoluta: o mesmo banco serve o localhost e a produção, e um
 * `https://localhost:3000/...` salvo no dev quebraria no ar.
 */
const UPLOADED_IMAGE = /^\/api\/images\/[0-9a-f]{24}$/i;
const HTTP_IMAGE = /^https?:\/\//i;

export const IMAGE_ID = /^[0-9a-f]{24}$/i;

export const isUploadedImageUrl = (value: string) => UPLOADED_IMAGE.test(value);

/** Link externo http(s) ou imagem enviada ao app. Nada de `javascript:`/`data:`. */
export const isImageUrl = (value: string) =>
  HTTP_IMAGE.test(value) || UPLOADED_IMAGE.test(value);

/** Torna absoluta uma imagem enviada, para quem vive fora da origem do app. */
export const absoluteImageUrl = (value: string, base: string) =>
  UPLOADED_IMAGE.test(value) ? `${base}${value}` : value;

/** O id de uma imagem enviada, ou null para qualquer outra URL. */
export const uploadedImageId = (value?: string | null) =>
  value && UPLOADED_IMAGE.test(value)
    ? value.slice('/api/images/'.length)
    : null;

/** Widths `/api/images/<id>?w=` resizes to; anything else gets the original. */
export const THUMB_WIDTHS = [320, 640, 960] as const;

export type ThumbWidth = (typeof THUMB_WIDTHS)[number];

export const parseThumbWidth = (value: string | null) =>
  THUMB_WIDTHS.find((width) => String(width) === value) ?? null;

/** A smaller copy of an uploaded image; external links are returned as they are. */
export const thumbImageUrl = (value: string, width: ThumbWidth) =>
  UPLOADED_IMAGE.test(value) ? `${value}?w=${width}` : value;

// A thumb slightly narrower than asked beats the next one up, which weighs
// more than twice as much (a 240px card asks for 384).
const thumbLoader = ({ src, width }: { src: string; width: number }) =>
  thumbImageUrl(src, THUMB_WIDTHS.find((w) => w >= width * 0.8) ?? 960);

/**
 * `next/image` props for a stored image: the app resizes and caches its own, so
 * the optimizer is skipped. Anything else loads from its address as it is.
 */
export const imageSourceProps = (src: string) =>
  isUploadedImageUrl(src) ? { loader: thumbLoader } : { unoptimized: true };
