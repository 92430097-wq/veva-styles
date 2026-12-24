/**
 * Product image with a graceful fallback.
 * If there is no URL, or the image fails to load, a styled brown/beige
 * placeholder with an icon is shown instead of a broken image.
 */
import { useState } from 'react';

export default function ProductImage({ src, alt, small = false, className = '' }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className={`img-placeholder ${small ? 'small' : ''} ${className}`} role="img" aria-label={alt}>
        <i className="bi bi-image" />
        {!small && <span>Veva Styles</span>}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}
