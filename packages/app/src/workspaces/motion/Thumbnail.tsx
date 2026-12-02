import { useEffect, useState } from 'react';
import { cx } from '../../components/ui/cx';
import { FiImage } from 'react-icons/fi';
import { useBlobUrl } from './useBlobUrl';

/**
 * An item's still. When the browser cannot show one (HEIC outside Safari, a video on
 * its own), the frame shows the tool's mark instead of a broken picture; the card's
 * own caption already says what the item is.
 */
export function Thumbnail({ blob, large = false }: { blob?: Blob; large?: boolean }) {
  const url = useBlobUrl(blob);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [blob]);
  const shown = url && !failed;
  return (
    <span className={cx(large ? 'pf-still' : 'pf-thumb', !shown && 'is-empty')}>
      {shown ? (
        <img src={url} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
      ) : (
        <span className="pf-thumb-label">
          <FiImage aria-hidden />
        </span>
      )}
    </span>
  );
}
