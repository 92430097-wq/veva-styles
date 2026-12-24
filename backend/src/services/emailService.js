/**
 * E-mail notifications with nodemailer.
 * Optional: if SMTP_HOST / SMTP_USER / SMTP_PASS are empty, e-mails are skipped
 * (with a log line) and the app keeps working normally.
 */
import nodemailer from 'nodemailer';
import config from '../config/env.js';
import { emailDecision } from './deliveryGuard.js';

const { host, port, secure, user, pass, from } = config.smtp;
const isEnabled = Boolean(host && user && pass);

// Create the transporter once and reuse it.
const transporter = isEnabled
  ? nodemailer.createTransport({ host, port, secure, auth: { user, pass }, connectionTimeout: 15000 })
  : null;

/** Turn an SMTP error into one clear log line with a hint on how to fix it. */
const describeError = (err) => {
  const code = `${err.code || 'ERROR'}${err.responseCode ? ` ${err.responseCode}` : ''}`;
  let hint = '';
  if (err.responseCode === 535 || err.code === 'EAUTH') {
    hint = ' -> Login rejected. For Gmail, SMTP_PASS must be a 16-character App Password (https://myaccount.google.com/apppasswords), not your normal password.';
  } else if (['ETIMEDOUT', 'ECONNREFUSED', 'ECONNECTION', 'ESOCKET'].includes(err.code)) {
    hint = ' -> Cannot reach the SMTP server. Try SMTP_PORT=465 with SMTP_SECURE=true.';
  }
  return `[${code}] ${err.message.split('\n')[0]}${hint}`;
};

/**
 * Called once at startup: logs clearly whether e-mail is enabled and whether
 * the SMTP login actually works, so a wrong password is visible immediately.
 */
export const verifyEmailConfig = async () => {
  if (config.notify.mode !== 'send') {
    console.log('[email] LOG ONLY (NOTIFY_MODE=log): e-mails are written to the log, not sent.');
    return false;
  }
  if (!isEnabled) {
    console.log('[email] DISABLED: SMTP_HOST, SMTP_USER or SMTP_PASS is empty in .env.');
    return false;
  }
  try {
    await transporter.verify();
    console.log(`[email] ENABLED: logged in to ${host}:${port} as ${user}.`);
    return true;
  } catch (err) {
    console.error(`[email] ENABLED but SMTP login FAILED for ${user} on ${host}:${port} ${describeError(err)}`);
    return false;
  }
};

/** Wrap content in a simple brown/beige branded layout. */
const layout = (title, content) => `
  <div style="font-family:Arial,sans-serif;background:#F5F0E6;padding:24px">
    <div style="max-width:560px;margin:auto;background:#ffffff;border-radius:8px;overflow:hidden">
      <div style="background:#2B1D14;color:#C8A97E;padding:20px;text-align:center">
        <h1 style="margin:0;font-family:Georgia,serif">Veva Styles</h1>
      </div>
      <div style="padding:24px;color:#2B1D14">
        <h2 style="margin-top:0">${title}</h2>
        ${content}
      </div>
      <div style="background:#E8DCC4;color:#3E2723;padding:12px;text-align:center;font-size:12px">
        Men's fashion, crafted with character.
      </div>
    </div>
  </div>`;

/**
 * Send an e-mail. Never throws: failures are logged so a broken SMTP server
 * can never break signup or checkout.
 */
export const sendEmail = async ({ to, subject, html }) => {
  const decision = emailDecision(to);
  if (!decision.send) {
    console.log(`[email] Not sent (${decision.reason}): "${subject}" to ${to}`);
    return false;
  }
  if (!isEnabled) {
    console.log(`[email] Skipped "${subject}" to ${to} (SMTP not configured)`);
    return false;
  }
  try {
    const info = await transporter.sendMail({ from, to, subject, html });
    console.log(`[email] Sent "${subject}" to ${to} (${info.response})`);
    return true;
  } catch (err) {
    console.error(`[email] FAILED "${subject}" to ${to} ${describeError(err)}`);
    return false;
  }
};

const money = (value) => `$${Number(value).toFixed(2)}`;

/** Escape user-provided text before putting it inside HTML (prevents HTML injection). */
const esc = (text = '') =>
  String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const sendWelcomeEmail = (user) =>
  sendEmail({
    to: user.email,
    subject: 'Welcome to Veva Styles',
    html: layout(
      `Welcome, ${esc(user.name)}!`,
      `<p>Your account has been created. Discover our latest shirts, jackets, shoes and accessories.</p>
       <p>Thank you for joining us.</p>`
    ),
  });

export const sendOrderConfirmationEmail = (user, order, items) => {
  const rows = items
    .map(
      (item) => `<tr>
        <td style="padding:6px 0">${esc(item.name)}${item.size ? ` (${esc(item.size)})` : ''} × ${item.quantity}</td>
        <td style="padding:6px 0;text-align:right">${money(item.unit_price * item.quantity)}</td>
      </tr>`
    )
    .join('');

  return sendEmail({
    to: user.email,
    subject: `Order #${order.id} confirmed`,
    html: layout(
      `Thank you for your order, ${esc(user.name)}!`,
      `<p>We received your order <strong>#${order.id}</strong> and will start preparing it soon.</p>
       <table style="width:100%;border-collapse:collapse">${rows}
         <tr><td style="padding-top:12px;border-top:1px solid #E8DCC4"><strong>Total</strong></td>
             <td style="padding-top:12px;border-top:1px solid #E8DCC4;text-align:right"><strong>${money(order.total)}</strong></td></tr>
       </table>
       <p>Shipping to: ${esc(order.shipping_address)}</p>`
    ),
  });
};

export const sendOrderStatusEmail = (user, order) =>
  sendEmail({
    to: user.email,
    subject: `Order #${order.id} is now ${order.status}`,
    html: layout(
      'Your order has been updated',
      `<p>Hi ${esc(user.name)}, the status of your order <strong>#${order.id}</strong> is now
       <strong style="text-transform:capitalize">${order.status}</strong>.</p>`
    ),
  });
