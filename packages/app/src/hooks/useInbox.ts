import { useEffect, useEffectEvent, useRef } from 'react';

/**
 * Takes files routed to a tool from outside it (the home drop) exactly once: the
 * handler receives them, then the sender is told they were taken so it clears them.
 * The identity guard keeps a re-run effect (Strict Mode, re-render before the sender
 * clears) from adding the same delivery twice.
 */
export function useInbox(
  incoming: File[] | undefined,
  onTaken: (() => void) | undefined,
  take: (files: File[]) => void,
) {
  const taken = useRef<File[] | undefined>(undefined);
  const receive = useEffectEvent((files: File[]) => {
    take(files);
    onTaken?.();
  });
  useEffect(() => {
    if (!incoming?.length || incoming === taken.current) return;
    taken.current = incoming;
    receive(incoming);
  }, [incoming]);
}
