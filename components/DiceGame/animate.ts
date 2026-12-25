/** A nudge on top of whatever the element is doing; skipped on reduced motion. */
export const animate = (
  el: Element | null,
  frames: Keyframe[],
  duration: number
) => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  el?.animate(frames, {
    duration,
    easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
    composite: 'add',
  });
};
