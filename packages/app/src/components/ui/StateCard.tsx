import type { ReactNode } from 'react';
import { FiAlertTriangle } from 'react-icons/fi';

/**
 * A blocking state that replaces a pane: the browser cannot run the tool, or the
 * interface crashed. It explains what happened and offers the one recovery path.
 */
export function StateCard({
  title,
  body,
  detail,
  action,
  testId,
}: {
  title: string;
  body: string;
  /** Technical detail for a report, set smaller. */
  detail?: string;
  action?: ReactNode;
  testId?: string;
}) {
  return (
    <div className="pf-state" role="alert" data-testid={testId}>
      <span className="pf-state-icon" aria-hidden>
        <FiAlertTriangle />
      </span>
      <h2>{title}</h2>
      <p>{body}</p>
      {detail && <p className="pf-state-detail">{detail}</p>}
      {action}
    </div>
  );
}
