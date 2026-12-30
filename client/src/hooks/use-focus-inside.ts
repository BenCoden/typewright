import { useEffect, useRef } from 'react';

/**
 * Moves the keyboard into a panel when it opens, and back when it closes.
 * With `trap`, Tab stays inside, for panels that cover the page.
 */
export function useFocusInside<T extends HTMLElement>(trap: boolean) {
  const ref = useRef<T | null>(null);

  useEffect(() => {
    const panel = ref.current;
    if (!panel) return;
    const before = document.activeElement as HTMLElement | null;
    panel.focus({ preventScroll: true });

    function onKeyDown(event: KeyboardEvent) {
      if (!trap || event.key !== 'Tab' || !panel) return;
      const stops = panel.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input');
      const first = stops[0];
      const last = stops[stops.length - 1];
      const current = document.activeElement;
      if (event.shiftKey && (current === first || current === panel)) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && current === last) {
        event.preventDefault();
        first?.focus();
      }
    }

    panel.addEventListener('keydown', onKeyDown);
    return () => {
      panel.removeEventListener('keydown', onKeyDown);
      // Not if the reader has already clicked somewhere else.
      if (panel.contains(document.activeElement) || document.activeElement === document.body) {
        before?.focus({ preventScroll: true });
      }
    };
  }, [trap]);

  return ref;
}
