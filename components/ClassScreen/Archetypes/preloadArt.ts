/** Art already in the browser, so it is shown without a skeleton. */
const ready = new Set<string>();
const pending = new Set<string>();

export const isArtReady = (src: string) => ready.has(src);

export const markArtReady = (src: string) => {
  ready.add(src);
};

/** Downloads an art ahead of its opening. A failed one may be tried again. */
export const preloadArt = (src?: string) => {
  if (!src || ready.has(src) || pending.has(src)) return;
  pending.add(src);
  const image = new window.Image();
  image.onload = () => {
    pending.delete(src);
    ready.add(src);
  };
  image.onerror = () => {
    pending.delete(src);
  };
  image.src = src;
};
