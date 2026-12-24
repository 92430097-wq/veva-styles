/**
 * Friendly notice shown while the API is slow to answer (usually because the
 * free server is waking up). Requests keep retrying in the background, the
 * cart stays in the browser, and the page fills in by itself when the server
 * is ready.
 */
import { useEffect, useState } from 'react';

export default function WakingBanner() {
  const [waking, setWaking] = useState(false);

  useEffect(() => {
    const onWaking = (e) => setWaking(Boolean(e.detail));
    window.addEventListener('api:waking', onWaking);
    return () => window.removeEventListener('api:waking', onWaking);
  }, []);

  if (!waking) return null;

  return (
    <div className="waking-banner" role="status" aria-live="polite">
      <span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />
      Opening the store, this can take up to a minute after a quiet period. Your cart is safe.
    </div>
  );
}
