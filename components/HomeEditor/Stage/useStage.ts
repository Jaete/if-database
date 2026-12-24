'use client';

import { useEffect, useRef, useState } from 'react';

import type { IHomeContent } from '@/db/home/home';
import type { INavGroup } from '@/lib/navEntries';
import { useCssHandles } from '@/hooks/useCssHandles';
import HomeSceneHandles from '../../HomeScene/handles';

/** Pairs of groups whose plates cover each other in the rendered canvas. */
const findOverlaps = (
  canvas: HTMLElement,
  groups: readonly INavGroup[],
  card: string
): string[] => {
  const boxes = Array.from(
    canvas.querySelectorAll<HTMLElement>('[data-plate]')
  ).flatMap((plate) => {
    const box = plate.querySelector(`.${card}`)?.getBoundingClientRect();
    const group = groups.find(({ key }) => key === plate.dataset.plate);
    return box && box.width > 0 && group ? [{ box, label: group.label }] : [];
  });

  return boxes.flatMap(({ box: a, label }, index) =>
    boxes
      .slice(index + 1)
      .filter(
        ({ box: b }) =>
          a.left < b.right &&
          b.left < a.right &&
          a.top < b.bottom &&
          b.top < a.bottom
      )
      .map((other) => `${label} e ${other.label}`)
  );
};

/** Fits a canvas of a fixed logical width into the column, scaled down. */
export const useStage = (
  width: number,
  content: IHomeContent,
  groups: readonly INavGroup[]
) => {
  const scene = useCssHandles(HomeSceneHandles);
  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ column: 0, height: 0 });
  const [overlaps, setOverlaps] = useState<string[]>([]);

  useEffect(() => {
    const viewport = viewportRef.current;
    const canvas = canvasRef.current;
    if (!viewport || !canvas) return;
    const observer = new ResizeObserver(() => {
      setSize({
        column: viewport.clientWidth,
        height: canvas.offsetHeight,
      });
    });
    observer.observe(viewport);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    // After layout, so the plates are measured where they were just put.
    const frame = requestAnimationFrame(() => {
      if (canvasRef.current) {
        setOverlaps(
          findOverlaps(canvasRef.current, groups, scene.homeScenePlateCard)
        );
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [content, groups, width, size, scene]);

  const scale = size.column ? Math.min(1, size.column / width) : 1;

  return {
    viewportRef,
    canvasRef,
    scale,
    height: size.height ? size.height * scale : undefined,
    overlaps,
  };
};
