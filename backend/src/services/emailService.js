/**
 * Store e-mail: builds an e-mail from a template, decides whether it may be
 * sent (services/deliveryGuard.js), sends it through the provider and writes
 * the result to the email_log table, so the admin can see it and resend it.
 *
 * Providers (EMAIL_PROVIDER, see config/env.js):
 *   - gmail: Gmail API over HTTPS with OAuth2 (permission gmail.send only);
 *            works on Render, whose free plan blocks SMTP
 *   - brevo: Brevo's HTTPS API (for a later own domain)
 *   - smtp:  nodemailer, for a laptop with an SMTP account
 *   - none:  nothing is sent; e-mails are logged as "skipped"
 *
 * Never throws: an e-mail problem must never stop a signup or an order.
 */
import nodemailer from 'nodemailer';
import config from '../config/env.js';
import { query } from '../db/pool.js';
import { emailDecision } from './deliveryGuard.js';
import { renderEmail, KIND_LABELS } from './emailTemplates.js';

// BREVO_API_BASE lets the tests talk to a fake Brevo on this computer.
// Ignored in production, so the real key can only ever go to api.brevo.com.
const BREVO_BASE = (!config.isProduction && process.env.BREVO_API_BASE) || 'https://api.brevo.com';
const BREVO_URL = `${BREVO_BASE}/v3/smtp/email`;
const BREVO_ACCOUNT_URL = `${BREVO_BASE}/v3/account`;
const TIMEOUT_MS = 15000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const oneLine = (text, max = 300) => String(text || '').replace(/\s+/g, ' ').trim().slice(0, max);

/* ------------------------------------------------------------------ */
/* Providers. Each returns { ok, messageId?, error?, retryable? }       */
/* ------------------------------------------------------------------ */

const sendWithBrevo = async ({ to, toName, subject, html, text, tags }) => {
  const { brevoApiKey, fromEmail, fromName, replyTo } = config.email;
  if (!brevoApiKey) return { ok: false, error: 'BREVO_API_KEY is not set', retryable: false, notConfigured: true };
  if (!fromEmail) return { ok: false, error: 'EMAIL_FROM is not set', retryable: false, notConfigured: true };

  let res;
  try {
    res = await fetch(BREVO_URL, {
      method: 'POST',
      headers: { 'api-key': brevoApiKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { email: fromEmail, name: fromName.slice(0, 70) },
        to: [{ email: to, ...(toName ? { name: String(toName).slice(0, 70) } : {}) }],
        replyTo: { email: replyTo || fromEmail, name: fromName.slice(0, 70) },
        subject,
        htmlContent: html,
        textContent: text,
        tags,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    return { ok: false, error: `Cannot reach Brevo (${err.name === 'TimeoutError' ? 'timeout' : err.message})`, retryable: true };
  }

  const body = await res.json().catch(() => ({}));
  if (res.ok) return { ok: true, messageId: body.messageId || (body.messageIds || [])[0] || '' };

  let hint = '';
  if (res.status === 401) {
    hint = /ip/i.test(body.message || '')
      ? ' -> Brevo blocked the server IP: Brevo > Settings > Security > Authorised IPs, deactivate blocking for API keys.'
      : ' -> BREVO_API_KEY is wrong or was deleted.';
  } else if (res.status === 400 && /sender/i.test(body.message || '')) {
    hint = ' -> EMAIL_FROM must be a verified sender in Brevo (Senders, Domains & Dedicated IPs > Senders).';
  } else if (res.status === 402 || /credit/i.test(body.message || '')) {
    hint = ' -> The Brevo daily limit or credits are used up.';
  }
  return {
    ok: false,
    error: `Brevo ${res.status} ${body.code || ''}: ${oneLine(body.message, 200)}${hint}`.replace(/\s+:/, ':'),
    retryable: res.status === 429 || res.status >= 500,
  };
};

let smtpTransport = null;
const sendWithSmtp = async ({ to, subject, html, text }) => {
  const { host, port, secure, user, pass, from } = config.smtp;
  if (!host || !user || !pass) return { ok: false, error: 'SMTP is not configured', retryable: false, notConfigured: true };
  smtpTransport ||= nodemailer.createTransport({ host, port, secure, auth: { user, pass }, connectionTimeout: TIMEOUT_MS });
  const sender = config.email.fromEmail ? `"${config.email.fromName}" <${config.email.fromEmail}>` : from || user;
  try {
    const info = await smtpTransport.sendMail({ from: sender, replyTo: config.email.replyTo || undefined, to, subject, html, text });
    return { ok: true, messageId: info.messageId || '' };
  } catch (err) {
    const retryable = ['ETIMEDOUT', 'ECONNREFUSED', 'ECONNECTION', 'ESOCKET'].includes(err.code);
    return { ok: false, error: `SMTP ${err.code || ''} ${err.responseCode || ''}: ${oneLine(err.message, 200)}`, retryable };
  }
};

/* ---------- Gmail API (HTTPS + OAuth2, permission gmail.send only) ---------- */

// GOOGLE_API_BASE lets the tests talk to a fake Google on this computer.
// Ignored in production, so the real tokens can only ever go to Google.
const GOOGLE_FAKE = !config.isProduction && process.env.GOOGLE_API_BASE;
const GOOGLE_TOKEN_URL = GOOGLE_FAKE ? `${GOOGLE_FAKE}/token` : 'https://oauth2.googleapis.com/token';
const GMAIL_SEND_URL = GOOGLE_FAKE
  ? `${GOOGLE_FAKE}/gmail/v1/users/me/messages/send`
  : 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
export const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.send';

// Error texts start with these words so Admin > Emails can show a warning.
export const PROBLEM_PREFIXES = ['Google access revoked:', 'Gmail daily limit reached:', 'Google settings wrong:'];

// Builds the complete message (headers, plain text + HTML) in memory only:
// this nodemailer transport never connects anywhere.
const mimeBuilder = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'unix' });

let gmailAccess = { token: '', expiresAt: 0 };

/** A short-lived access token from the refresh token (cached ~1 hour). */
const getGmailAccessToken = async ({ force = false } = {}) => {
  if (!force && gmailAccess.token && Date.now() < gmailAccess.expiresAt - 60_000) {
    return { ok: true, token: gmailAccess.token };
  }
  const { clientId, clientSecret, refreshToken } = config.email.gmail;
  const missing = [['GMAIL_CLIENT_ID', clientId], ['GMAIL_CLIENT_SECRET', clientSecret], ['GMAIL_REFRESH_TOKEN', refreshToken]]
    .filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) return { ok: false, error: `${missing.join(', ')} not set`, notConfigured: true };

  let res;
  try {
    res = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    return { ok: false, error: `Cannot reach Google (${err.name === 'TimeoutError' ? 'timeout' : err.message})`, retryable: true };
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    gmailAccess = { token: '', expiresAt: 0 };
    if (body.error === 'invalid_grant') {
      return {
        ok: false,
        error: 'Google access revoked: the refresh token was revoked or has expired (invalid_grant). ' +
          'Create a new refresh token and put it in GMAIL_REFRESH_TOKEN on Render, then resend the failed emails.',
      };
    }
    if (['invalid_client', 'unauthorized_client'].includes(body.error)) {
      return {
        ok: false,
        error: `Google settings wrong: GMAIL_CLIENT_ID or GMAIL_CLIENT_SECRET is not accepted (${body.error}). ` +
          'Copy them again from Google Cloud > Clients.',
      };
    }
    return {
      ok: false,
      error: `Google sign-in error ${res.status} ${body.error || ''}: ${oneLine(body.error_description, 200)}`,
      retryable: res.status >= 500,
    };
  }
  if (body.scope && !String(body.scope).split(' ').includes(GMAIL_SCOPE)) {
    return {
      ok: false,
      error: 'Google settings wrong: the refresh token was not created with the gmail.send permission. Create it again with that permission only.',
    };
  }
  gmailAccess = { token: body.access_token, expiresAt: Date.now() + (Number(body.expires_in) || 3600) * 1000 };
  return { ok: true, token: gmailAccess.token };
};

/** How many emails Gmail accepted from this store in the last 24 hours. */
export const gmailSentLast24h = async () => {
  const { rows } = await query(
    "SELECT COUNT(*)::int AS n FROM email_log WHERE provider = 'gmail' AND status = 'sent' AND sent_at > NOW() - INTERVAL '24 hours'"
  );
  return rows[0].n;
};

const describeGmailError = (status, body) => {
  const err = body.error || {};
  const reasons = (err.errors || []).map((e) => e.reason);
  const message = oneLine(err.message, 200);
  if (reasons.includes('dailyLimitExceeded') || /daily|sending limit/i.test(message)) {
    return {
      error: `Gmail daily limit reached: Google refused to send more today ("${message}"). ` +
        'Sending works again within 24 hours; then resend the failed emails here.',
      retryable: false,
    };
  }
  if (status === 403 && (reasons.includes('insufficientPermissions') || /scope|permission/i.test(message))) {
    return { error: `Google settings wrong: the token is missing the gmail.send permission ("${message}").`, retryable: false };
  }
  const code = reasons[0] || err.status || '';
  return { error: `Gmail ${status}${code ? ` ${code}` : ''}: ${message}`, retryable: status === 429 || status >= 500 };
};

const sendWithGmail = async ({ to, toName, subject, html, text, tags }) => {
  const { fromEmail, fromName, replyTo, gmail } = config.email;
  if (!fromEmail) return { ok: false, error: 'EMAIL_FROM is not set', notConfigured: true };

  // Our own daily cap, so Google's limit is never hit by surprise.
  try {
    const sent = await gmailSentLast24h();
    if (sent >= gmail.dailyLimit) {
      return {
        ok: false,
        error: `Gmail daily limit reached: ${sent} emails were sent in the last 24 hours (limit GMAIL_DAILY_LIMIT=${gmail.dailyLimit}). ` +
          'Resend this email here later.',
      };
    }
  } catch (err) {
    console.error(`[email] Could not count today's Gmail emails (${err.message}); sending anyway.`);
  }

  let raw;
  try {
    const built = await mimeBuilder.sendMail({
      from: { name: fromName, address: fromEmail },
      to: toName ? { name: String(toName), address: to } : to,
      replyTo: replyTo || fromEmail,
      subject,
      text,
      html,
      headers: tags?.length ? { 'X-Veva-Email': tags.join(',') } : {},
    });
    raw = built.message.toString('base64url');
  } catch (err) {
    return { ok: false, error: `Could not build the email: ${err.message}` };
  }

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const access = await getGmailAccessToken({ force: attempt > 0 });
    if (!access.ok) return access;
    let res;
    try {
      res = await fetch(GMAIL_SEND_URL, {
        method: 'POST',
        headers: { authorization: `Bearer ${access.token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ raw }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      return { ok: false, error: `Cannot reach Gmail (${err.name === 'TimeoutError' ? 'timeout' : err.message})`, retryable: true };
    }
    const body = await res.json().catch(() => ({}));
    if (res.ok) return { ok: true, messageId: body.id || '' };
    // An expired access token: get a fresh one once and try again.
    if (res.status === 401 && attempt === 0) {
      gmailAccess = { token: '', expiresAt: 0 };
      continue;
    }
    return { ok: false, ...describeGmailError(res.status, body) };
  }
  return { ok: false, error: 'Gmail refused the access token twice', retryable: false };
};

const PROVIDERS = { gmail: sendWithGmail, brevo: sendWithBrevo, smtp: sendWithSmtp };

/** Send once, retry once after 2 s if the error is temporary. */
const sendWithRetry = async (message) => {
  const provider = PROVIDERS[config.email.provider];
  if (!provider) return { ok: false, error: `No e-mail provider (EMAIL_PROVIDER=${config.email.provider})`, notConfigured: true, attempts: 0 };
  let result = await provider(message);
  let attempts = 1;
  if (!result.ok && result.retryable) {
    await sleep(2000);
    result = await provider(message);
    attempts = 2;
  }
  return { ...result, attempts };
};

/* ------------------------------------------------------------------ */
/* email_log                                                           */
/* ------------------------------------------------------------------ */

const insertLog = async ({ kind, to, subject, userId, orderId, data }) => {
  try {
    const { rows } = await query(
      `INSERT INTO email_log (kind, to_email, subject, user_id, order_id, data)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [kind, to, subject, userId || null, orderId || null, JSON.stringify(data || {})]
    );
    return rows[0].id;
  } catch (err) {
    console.error(`[email] Could not write email_log (${err.message}); sending anyway.`);
    return null;
  }
};

const updateLog = async (id, { status, error = null, messageId = null, attempts = 0 }) => {
  if (!id) return null;
  try {
    const { rows } = await query(
      `UPDATE email_log
          SET status = $2::varchar,
              error = $3::text,
              provider = $4::varchar,
              provider_message_id = COALESCE($5::text, provider_message_id),
              attempts = attempts + $6::int,
              last_attempt_at = CASE WHEN $6::int > 0 THEN NOW() ELSE last_attempt_at END,
              sent_at = CASE WHEN $2::varchar = 'sent' THEN NOW() ELSE sent_at END
        WHERE id = $1
        RETURNING *`,
      [id, status, error, config.email.provider, messageId, attempts]
    );
    return rows[0];
  } catch (err) {
    console.error(`[email] Could not update email_log #${id}: ${err.message}`);
    return null;
  }
};

/**
 * Render, check, send, log. `data` is what the template needs; `stored` is
 * what is saved in email_log to send it again later (defaults to `data`;
 * the password-reset link is never stored).
 * Returns the email_log row (or a plain object if logging failed).
 */
const deliver = async ({ kind, to, toName, userId, orderId, data, stored = data, logId = null }) => {
  const label = KIND_LABELS[kind] || kind;
  let email;
  try {
    email = renderEmail(kind, data);
  } catch (err) {
    console.error(`[email] FAILED to build "${label}" for ${to}: ${err.message}`);
    return null;
  }

  const id = logId || (await insertLog({ kind, to, subject: email.subject, userId, orderId, data: stored }));
  const decision = emailDecision(to);

  if (!decision.send) {
    console.log(`[email] Not sent (${decision.reason}): "${email.subject}" to ${to}`);
    // On the laptop and in tests the reset link must still be usable.
    if (kind === 'password_reset' && !config.isProduction) {
      console.log(`[email] (development only) reset link for ${to}: ${data.link}`);
    }
    return (await updateLog(id, { status: 'skipped', error: decision.reason })) || { id, status: 'skipped' };
  }

  const result = await sendWithRetry({
    to,
    toName,
    subject: email.subject,
    html: email.html,
    text: email.text,
    tags: [kind],
  });

  if (result.ok) {
    console.log(`[email] Sent "${email.subject}" to ${to} (${config.email.provider} ${result.messageId || ''})`.trim());
    return (await updateLog(id, { status: 'sent', messageId: result.messageId, attempts: result.attempts })) || { id, status: 'sent' };
  }

  const status = result.notConfigured ? 'skipped' : 'failed';
  console.error(`[email] ${status === 'failed' ? 'FAILED' : 'Not sent'} "${email.subject}" to ${to}: ${result.error}`);
  return (await updateLog(id, { status, error: result.error, attempts: result.attempts })) || { id, status };
};

/** Background wrapper: never throws, never delays the API response. */
export const deliverInBackground = (args) => {
  Promise.resolve()
    .then(() => deliver(args))
    .catch((err) => console.error(`[email] Unexpected error: ${err.message}`));
};

/* ------------------------------------------------------------------ */
/* The store's e-mails                                                 */
/* ------------------------------------------------------------------ */

/** Order snapshot for e-mails (what the customer bought, at that moment). */
export const orderSnapshot = (order, items = []) => ({
  order: {
    id: order.id,
    total: Number(order.total),
    status: order.status,
    shipping_address: order.shipping_address,
    phone: order.phone || '',
    created_at: order.created_at,
  },
  items: items.map((i) => ({
    name: i.name || i.product_name,
    size: i.size || '',
    quantity: Number(i.quantity),
    unit_price: Number(i.unit_price),
  })),
});

export const sendWelcomeEmail = (user) =>
  deliver({ kind: 'welcome', to: user.email, toName: user.name, userId: user.id, data: { name: user.name } });

export const sendOrderReceivedEmail = (user, order, items) =>
  deliver({
    kind: 'order_received',
    to: user.email,
    toName: user.name,
    userId: user.id,
    orderId: order.id,
    data: { name: user.name, ...orderSnapshot(order, items) },
  });

export const sendAdminNewOrderEmail = (user, order, items) => {
  if (!config.store.email) {
    console.log(`[email] No STORE_EMAIL: the store was not e-mailed about order #${order.id}.`);
    return null;
  }
  return deliver({
    kind: 'admin_new_order',
    to: config.store.email,
    toName: config.store.name,
    userId: user.id,
    orderId: order.id,
    data: { customer: { name: user.name, email: user.email, phone: user.phone || '' }, ...orderSnapshot(order, items) },
  });
};

export const sendOrderStatusEmail = (user, order) =>
  deliver({
    kind: 'order_status',
    to: user.email,
    toName: user.name,
    userId: user.id,
    orderId: order.id,
    data: { name: user.name, status: order.status, ...orderSnapshot(order) },
  });

export const sendOrderCancelledEmail = (user, order, items, cancelledBy) =>
  deliver({
    kind: 'order_cancelled',
    to: user.email,
    toName: user.name,
    userId: user.id,
    orderId: order.id,
    data: { name: user.name, cancelledBy, ...orderSnapshot(order, items) },
  });

/** The link is passed to the template but NOT stored in email_log. */
export const sendPasswordResetEmail = (user, link, minutes) =>
  deliver({
    kind: 'password_reset',
    to: user.email,
    toName: user.name,
    userId: user.id,
    data: { name: user.name, link, minutes },
    stored: { name: user.name, minutes },
  });

/* ------------------------------------------------------------------ */
/* Admin: resend                                                       */
/* ------------------------------------------------------------------ */

export class ResendError extends Error {}

/** Send an e-mail from email_log again, with the content saved at the time. */
export const resendEmail = async (id) => {
  const { rows } = await query('SELECT * FROM email_log WHERE id = $1', [id]);
  const row = rows[0];
  if (!row) throw new ResendError('not_found');
  if (row.kind === 'password_reset') throw new ResendError('password_reset');
  return deliver({
    kind: row.kind,
    to: row.to_email,
    userId: row.user_id,
    orderId: row.order_id,
    data: row.data,
    logId: row.id,
  });
};

/* ------------------------------------------------------------------ */
/* Provider check (startup and npm run test:email)                     */
/* ------------------------------------------------------------------ */

/** Checks the provider settings without sending anything. { ok, message } */
export const checkProvider = async () => {
  const { provider, brevoApiKey, fromEmail } = config.email;
  if (provider === 'gmail') {
    const access = await getGmailAccessToken({ force: true });
    if (!access.ok) return { ok: false, message: access.error };
    let usage = '';
    try {
      usage = ` Sent in the last 24 h: ${await gmailSentLast24h()} of ${config.email.gmail.dailyLimit}.`;
    } catch {
      // no database (e.g. npm run test:email): skip the count
    }
    return { ok: true, message: `Google access works (gmail.send). Sender: ${fromEmail || '(EMAIL_FROM not set!)'}.${usage}` };
  }
  if (provider === 'brevo') {
    if (!brevoApiKey) return { ok: false, message: 'BREVO_API_KEY is empty.' };
    try {
      const res = await fetch(BREVO_ACCOUNT_URL, {
        headers: { 'api-key': brevoApiKey, accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) return { ok: true, message: `Brevo API key works. Sender: ${fromEmail || '(EMAIL_FROM not set!)'}` };
      const ipHint = /ip/i.test(body.message || '')
        ? ' -> Brevo blocked this IP: Settings > Security > Authorised IPs, deactivate blocking for API keys.'
        : '';
      return { ok: false, message: `Brevo rejected the API key (${res.status}): ${oneLine(body.message, 200)}${ipHint}` };
    } catch (err) {
      return { ok: false, message: `Cannot reach Brevo: ${err.message}` };
    }
  }
  if (provider === 'smtp') {
    const { host, port, user, pass, secure } = config.smtp;
    if (!host || !user || !pass) return { ok: false, message: 'SMTP_HOST, SMTP_USER or SMTP_PASS is empty.' };
    try {
      smtpTransport ||= nodemailer.createTransport({ host, port, secure, auth: { user, pass }, connectionTimeout: TIMEOUT_MS });
      await smtpTransport.verify();
      return { ok: true, message: `SMTP login OK on ${host}:${port}.` };
    } catch (err) {
      return { ok: false, message: `SMTP login FAILED on ${host}:${port}: ${oneLine(err.message, 200)}` };
    }
  }
  return { ok: false, message: `No e-mail provider (EMAIL_PROVIDER=${provider}). Set BREVO_API_KEY.` };
};

/** Send one already-built message, bypassing email_log (only for npm run test:email -- --send). */
export const sendDirect = (message) => sendWithRetry(message);

/** Logs once at startup whether e-mail will really be sent. Never throws. */
export const verifyEmailConfig = async () => {
  if (config.notify.mode !== 'send') {
    console.log('[email] LOG ONLY (NOTIFY_MODE=log): e-mails are written to the log and email_log, not sent.');
    return false;
  }
  const { ok, message } = await checkProvider();
  if (ok) console.log(`[email] ENABLED (${config.email.provider}): ${message}`);
  else console.error(`[email] NOT WORKING (${config.email.provider}): ${message} E-mails will be logged as failed/skipped and can be resent from Admin > Emails.`);
  return ok;
};
