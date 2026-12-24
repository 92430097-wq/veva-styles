/**
 * Very small in-memory rate limiter (no extra dependency).
 * Counts requests per client IP in a sliding window. Good enough for one
 * server instance (Render free plan); limits reset when the server restarts.
 *
 *   router.post('/forgot-password', rateLimit({ windowMs: 15 * 60e3, max: 5 }), handler)
 */
import ApiError from '../utils/ApiError.js';

export const rateLimit = ({ windowMs, max, message = 'Too many attempts. Please wait a few minutes and try again.' }) => {
  const hits = new Map(); // ip -> [timestamps]

  // Forget old entries now and then so the map cannot grow forever.
  setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [ip, times] of hits) {
      const recent = times.filter((t) => t > cutoff);
      if (recent.length) hits.set(ip, recent);
      else hits.delete(ip);
    }
  }, windowMs).unref();

  return (req, res, next) => {
    const now = Date.now();
    const ip = req.ip || 'unknown';
    const recent = (hits.get(ip) || []).filter((t) => t > now - windowMs);
    if (recent.length >= max) {
      res.set('Retry-After', String(Math.ceil((recent[0] + windowMs - now) / 1000)));
      return next(new ApiError(429, message));
    }
    recent.push(now);
    hits.set(ip, recent);
    return next();
  };
};

export default rateLimit;
