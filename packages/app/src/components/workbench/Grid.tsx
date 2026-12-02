import type { ReactNode } from 'react';

/** Keep the distinguishing suffix visible without measuring text or shortening its accessible name. */
export function FileName({ name }: { name: string }) {
  const characters = Array.from(name);
  const split = Math.max(0, characters.length - 12);
  return (
    <span className="pf-file-name" data-tooltip={name}>
      <span>{characters.slice(0, split).join('')}</span>
      <span>{characters.slice(split).join('')}</span>
    </span>
  );
}

export function Grid({ children, testId = 'file-list' }: { children: ReactNode; testId?: string }) {
  return (
    <ul className="pf-grid" data-testid={testId}>
      {children}
    </ul>
  );
}

export type TileState = 'queued' | 'working' | 'done' | 'failed' | 'cancelled';

export function Tile({
  id,
  name,
  picture,
  state,
  progress,
  meta,
  mark,
  action,
  onOpen,
}: {
  id: string;
  name: string;
  picture: ReactNode;
  state: TileState;
  progress?: number;
  meta: ReactNode;
  mark?: ReactNode;
  action?: ReactNode;
  onOpen: (element: HTMLButtonElement) => void;
}) {
  return (
    <li className={`pf-tile is-${state}`} data-file-id={id}>
      <button
        type="button"
        className="pf-tile-open"
        aria-label={name}
        onClick={(event) => onOpen(event.currentTarget)}
      >
        <span className="pf-tile-image">
          {picture}
          {state === 'working' && (
            <span className="pf-tile-progress" aria-hidden>
              <span style={{ width: `${Math.max(3, Math.min(100, progress ?? 0))}%` }} />
            </span>
          )}
        </span>
        <FileName name={name} />
        <span className="pf-tile-caption">
          <span className="pf-tile-meta">{meta}</span>
          {mark}
        </span>
      </button>
      {action && <span className="pf-tile-action">{action}</span>}
    </li>
  );
}
