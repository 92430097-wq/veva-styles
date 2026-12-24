/**
 * Decides whether an e-mail or SMS may really be sent, or must only be logged.
 *
 * NOTIFY_MODE
 *   - "log"  : nothing is sent; the message is written to the log instead.
 *              Default on your laptop (NODE_ENV=development) and in every
 *              automated test.
 *   - "send" : messages are sent. Default in production.
 *
 * Extra rules that always apply:
 *   - Test domains (example.com, test.com, *.test, *.invalid, ...) are never
 *     sent to, in any mode, so fake accounts cannot cause bounces that hurt
 *     the sender reputation.
 *   - Outside production, even with NOTIFY_MODE=send, e-mail only goes to the
 *     addresses in DEV_EMAIL_ALLOWLIST (default: the store owner's address),
 *     and SMS are never sent.
 */
import config from '../config/env.js';

const BLOCKED_DOMAINS = new Set([
  'example.com', 'example.org', 'example.net', 'test.com', 'localhost',
]);
const BLOCKED_SUFFIXES = ['.example', '.test', '.invalid', '.localhost', '.example.com', '.test.com'];

export const isTestAddress = (email = '') => {
  const domain = String(email).trim().toLowerCase().split('@')[1] || '';
  if (!domain) return true;
  return BLOCKED_DOMAINS.has(domain) || BLOCKED_SUFFIXES.some((s) => domain.endsWith(s));
};

/** { send: boolean, reason: string } for one e-mail recipient. */
export const emailDecision = (to) => {
  if (isTestAddress(to)) return { send: false, reason: 'test address, never sent' };
  if (config.notify.mode !== 'send') return { send: false, reason: 'NOTIFY_MODE=log' };
  if (!config.isProduction && !config.notify.devAllowlist.includes(String(to).toLowerCase())) {
    return { send: false, reason: 'development: not in DEV_EMAIL_ALLOWLIST' };
  }
  return { send: true, reason: '' };
};

/** { send: boolean, reason: string } for one SMS. */
export const smsDecision = () => {
  if (config.notify.mode !== 'send') return { send: false, reason: 'NOTIFY_MODE=log' };
  if (!config.isProduction) return { send: false, reason: 'development: SMS are never sent' };
  return { send: true, reason: '' };
};
