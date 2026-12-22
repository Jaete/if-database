'use client';

import { useEffect, useRef, useState } from 'react';
import { ofType, type IScreenChannel } from '@/lib/alertScreen';
import type { useAlertSettings } from '../useAlertSettings';

const CODE_URL = '/api/alerts/obsidian/code';
const TTL_SECONDS = 10 * 60;
const POLL_MS = 5_000;

interface ICode {
  value: string;
  /** Client clock, so a skewed one does not expire it early. */
  until: number;
}

export const usePairing = (settings: ReturnType<typeof useAlertSettings>) => {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState<ICode | null>(null);
  const [left, setLeft] = useState(TTL_SECONDS);
  const [generating, setGenerating] = useState(false);
  const [copied, setCopied] = useState<'copied' | 'selected' | null>(null);
  const known = useRef<Set<string>>(new Set());
  const live = !!code && left > 0;
  const actions = useRef(settings);
  useEffect(() => {
    actions.current = settings;
  });

  useEffect(() => {
    if (!code) return;
    let warned = false;
    const timer = window.setInterval(() => {
      const seconds = Math.max(0, Math.ceil((code.until - Date.now()) / 1000));
      setLeft(seconds);
      if (!seconds) {
        window.clearInterval(timer);
        actions.current.focusOn('av-code-generate');
        actions.current.say('O código venceu. Gere outro.');
      } else if (seconds <= 60 && !warned) {
        warned = true;
        actions.current.say('Falta 1 minuto para o código vencer.');
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [code]);

  // The server does not push: look for the new device while the code is valid.
  useEffect(() => {
    if (!live) return;
    let done = false;
    const timer = window.setInterval(async () => {
      const next = await actions.current.refresh();
      if (done || !next) return;
      const device: IScreenChannel | undefined = ofType(
        next.channels,
        'obsidian'
      ).find((c) => !known.current.has(c.id));
      if (!device) return;
      done = true;
      setCode(null);
      setOpen(false);
      actions.current.note('obsidian', {
        tone: 'success',
        text: `${device.obsidian?.deviceName} pareado.`,
      });
      actions.current.focusOn('av-h-obsidian');
      void actions.current.inherit(next, device.id);
    }, POLL_MS);
    return () => {
      done = true;
      window.clearInterval(timer);
    };
  }, [live]);

  const cancel = () => {
    if (!code) return;
    setCode(null);
    fetch(CODE_URL, { method: 'DELETE', credentials: 'include' }).catch(
      () => {}
    );
  };

  const toggle = () => {
    if (open) cancel();
    setOpen(!open);
    settings.note('obsidian', undefined);
  };

  const generate = async (deviceIds: string[]) => {
    setGenerating(true);
    try {
      const response = await fetch(CODE_URL, {
        method: 'POST',
        credentials: 'include',
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.code) {
        throw new Error(body?.error || 'Não foi possível gerar o código.');
      }
      known.current = new Set(deviceIds);
      setCopied(null);
      setLeft(TTL_SECONDS);
      setCode({ value: body.code, until: Date.now() + TTL_SECONDS * 1000 });
      settings.note('obsidian', undefined);
      settings.focusOn('av-code-copy');
      settings.say('Código gerado. Vale 10 minutos.');
    } catch (error) {
      settings.note('obsidian', {
        tone: 'error',
        text: (error as Error).message,
      });
    }
    setGenerating(false);
  };

  const copy = async () => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code.value);
      setCopied('copied');
      settings.say('Código copiado');
    } catch {
      const output = document.getElementById('av-code');
      if (output) {
        const range = document.createRange();
        range.selectNodeContents(output);
        window.getSelection()?.removeAllRanges();
        window.getSelection()?.addRange(range);
      }
      setCopied('selected');
      settings.say('Código selecionado. Copie com o teclado.');
    }
  };

  return {
    open,
    code: code?.value ?? null,
    expired: !!code && left === 0,
    left,
    generating,
    copied,
    toggle,
    generate,
    copy,
    cancel: () => {
      cancel();
      settings.focusOn('av-code-generate');
      settings.say('Código cancelado');
    },
  };
};
