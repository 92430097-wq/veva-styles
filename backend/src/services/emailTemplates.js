/**
 * Email templates. Pure functions: data in, { subject, html, text } out.
 * Nothing here sends anything, so `npm run email:preview` can render every
 * email with sample data.
 *
 * Design: brown header, beige background, one column that is readable on a
 * phone (max 600px, 16px text, big buttons). Inline styles only, because most
 * email apps ignore <style> blocks. Every email also has a plain text part.
 */
import config from '../config/env.js';

const C = {
  brown: '#2B1D14',
  brownSoft: '#3E2723',
  tan: '#C8A97E',
  beige: '#F5F0E6',
  sand: '#E8DCC4',
  white: '#FFFFFF',
  muted: '#6D5D50',
};
const FONT = "Arial, Helvetica, sans-serif";
const SERIF = "Georgia, 'Times New Roman', serif";

/** Escape user-provided text before putting it inside HTML. */
export const esc = (text = '') =>
  String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const money = (value) => `$${Number(value || 0).toFixed(2)}`;
const firstName = (name = '') => String(name).trim().split(/\s+/)[0] || 'there';
const siteUrl = () => config.frontendUrl.replace(/\/+$/, '');
const storeName = () => config.store.name;

const STATUS_LABEL = {
  pending: 'Received',
  processing: 'Being prepared',
  shipped: 'On its way',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};
const STATUS_TEXT = {
  pending: 'We received your order and will confirm it soon.',
  processing: 'We are preparing your order.',
  shipped: 'Your order has left the store and is on its way to you.',
  delivered: 'Your order has been delivered. We hope you enjoy it.',
};

/* ------------------------------------------------------------------ */
/* Building blocks                                                     */
/* ------------------------------------------------------------------ */

const button = (href, label) => `
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0">
    <tr><td style="background:${C.brown};border-radius:6px">
      <a href="${esc(href)}" style="display:inline-block;padding:14px 26px;font-family:${FONT};font-size:16px;font-weight:bold;color:${C.tan};text-decoration:none;border-radius:6px">${esc(label)}</a>
    </td></tr>
  </table>`;

const p = (html) => `<p style="margin:0 0 16px;font-family:${FONT};font-size:16px;line-height:1.55;color:${C.brown}">${html}</p>`;
const small = (html) => `<p style="margin:0 0 12px;font-family:${FONT};font-size:13px;line-height:1.5;color:${C.muted}">${html}</p>`;

/** Order lines + total, as an HTML table that stays readable on a phone. */
const itemsTable = (items = [], total) => {
  const rows = items
    .map(
      (i) => `<tr>
        <td style="padding:10px 0;border-bottom:1px solid ${C.sand};font-family:${FONT};font-size:15px;color:${C.brown}">
          ${esc(i.name)}${i.size ? ` <span style="color:${C.muted}">(${esc(i.size)})</span>` : ''}
          <br><span style="font-size:13px;color:${C.muted}">${Number(i.quantity)} &times; ${money(i.unit_price)}</span>
        </td>
        <td style="padding:10px 0;border-bottom:1px solid ${C.sand};font-family:${FONT};font-size:15px;color:${C.brown};text-align:right;white-space:nowrap;vertical-align:top">
          ${money(Number(i.unit_price) * Number(i.quantity))}
        </td>
      </tr>`
    )
    .join('');
  return `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 20px;border-collapse:collapse">
    ${rows}
    <tr>
      <td style="padding:12px 0 0;font-family:${FONT};font-size:16px;font-weight:bold;color:${C.brown}">Total</td>
      <td style="padding:12px 0 0;font-family:${FONT};font-size:16px;font-weight:bold;color:${C.brown};text-align:right">${money(total)}</td>
    </tr>
  </table>`;
};

const itemsText = (items = [], total) =>
  [
    ...items.map(
      (i) =>
        `- ${i.name}${i.size ? ` (${i.size})` : ''}: ${Number(i.quantity)} x ${money(i.unit_price)} = ${money(Number(i.unit_price) * Number(i.quantity))}`
    ),
    `Total: ${money(total)}`,
  ].join('\n');

/** A small beige box with label/value lines (address, phone...). */
const infoBox = (lines) => `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;background:${C.beige};border-radius:6px">
    <tr><td style="padding:14px 16px;font-family:${FONT};font-size:15px;line-height:1.6;color:${C.brown}">
      ${lines.filter(([, v]) => v).map(([k, v]) => `<strong>${esc(k)}:</strong> ${esc(v)}`).join('<br>')}
    </td></tr>
  </table>`;
const infoText = (lines) => lines.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n');

const footerContact = () => {
  const { address, email, phone } = config.store;
  return [address, email, phone].filter(Boolean).join(' · ');
};

/** The common frame around every email. `preheader` is the preview line shown in the inbox list. */
const layout = ({ title, preheader, body }) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(title)}</title>
</head>
<body style="margin:0;padding:0;background:${C.beige}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader || '')}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.beige}">
  <tr><td align="center" style="padding:24px 12px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:${C.white};border-radius:10px;overflow:hidden">
      <tr><td align="center" style="background:${C.brown};padding:22px 16px">
        <a href="${esc(siteUrl())}" style="font-family:${SERIF};font-size:26px;font-weight:bold;letter-spacing:1px;color:${C.tan};text-decoration:none">${esc(storeName())}</a>
      </td></tr>
      <tr><td style="padding:28px 24px 12px">
        <h1 style="margin:0 0 18px;font-family:${SERIF};font-size:22px;line-height:1.3;color:${C.brown}">${esc(title)}</h1>
        ${body}
      </td></tr>
      <tr><td align="center" style="background:${C.sand};padding:16px;font-family:${FONT};font-size:12px;line-height:1.6;color:${C.brownSoft}">
        ${esc(storeName())} · Men's fashion, crafted with character.<br>
        ${footerContact() ? `${esc(footerContact())}<br>` : ''}
        <a href="${esc(siteUrl())}" style="color:${C.brownSoft}">${esc(siteUrl().replace(/^https?:\/\//, ''))}</a>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;

const textLayout = (title, body) =>
  `${storeName().toUpperCase()}\n\n${title}\n${'-'.repeat(Math.min(title.length, 60))}\n\n${body.trim()}\n\n--\n${storeName()} · Men's fashion, crafted with character.\n${[footerContact(), siteUrl()].filter(Boolean).join('\n')}\n`;

/* ------------------------------------------------------------------ */
/* The emails                                                         */
/* ------------------------------------------------------------------ */

/** data: { name } */
const welcome = ({ name }) => {
  const title = `Welcome, ${firstName(name)}!`;
  return {
    subject: `Welcome to ${storeName()}`,
    html: layout({
      title,
      preheader: 'Your account is ready.',
      body:
        p(`Your ${esc(storeName())} account is ready. You can now order shirts, pants, jackets, shoes and accessories and follow your orders from your account.`) +
        button(`${siteUrl()}/shop`, 'Visit the shop') +
        small('If you did not create this account, just reply to this email and we will close it.'),
    }),
    text: textLayout(
      title,
      `Your ${storeName()} account is ready. You can now order shirts, pants, jackets, shoes and accessories and follow your orders from your account.\n\nVisit the shop: ${siteUrl()}/shop\n\nIf you did not create this account, just reply to this email and we will close it.`
    ),
  };
};

/** data: { name, order: { id, total, shipping_address, phone, created_at }, items: [...] } */
const orderReceived = ({ name, order, items }) => {
  const title = `Thank you, ${firstName(name)}!`;
  const info = [
    ['Order number', `#${order.id}`],
    ['Delivery address', order.shipping_address],
    ['Phone', order.phone],
    ['Payment', 'Cash on delivery'],
  ];
  return {
    subject: `We received your order #${order.id}`,
    html: layout({
      title,
      preheader: `Order #${order.id}, total ${money(order.total)}.`,
      body:
        p(`We received your order <strong>#${order.id}</strong>. We will prepare it and let you know when it is on its way.`) +
        itemsTable(items, order.total) +
        infoBox(info) +
        button(`${siteUrl()}/dashboard`, 'View my orders') +
        small('Questions about your order? Just reply to this email.'),
    }),
    text: textLayout(
      title,
      `We received your order #${order.id}. We will prepare it and let you know when it is on its way.\n\n${itemsText(items, order.total)}\n\n${infoText(info)}\n\nView my orders: ${siteUrl()}/dashboard\n\nQuestions about your order? Just reply to this email.`
    ),
  };
};

/** data: { name, order: { id, total }, status } */
const orderStatus = ({ name, order, status }) => {
  const label = STATUS_LABEL[status] || status;
  const line = STATUS_TEXT[status] || `The status of your order is now "${status}".`;
  const title = `Order #${order.id}: ${label}`;
  return {
    subject: `Your order #${order.id}: ${label.toLowerCase()}`,
    html: layout({
      title,
      preheader: line,
      body:
        p(`Hi ${esc(firstName(name))},`) +
        p(esc(line)) +
        infoBox([['Order number', `#${order.id}`], ['Status', label], ['Total', money(order.total)]]) +
        button(`${siteUrl()}/dashboard`, 'View my orders') +
        small('Questions about your order? Just reply to this email.'),
    }),
    text: textLayout(
      title,
      `Hi ${firstName(name)},\n\n${line}\n\nOrder number: #${order.id}\nStatus: ${label}\nTotal: ${money(order.total)}\n\nView my orders: ${siteUrl()}/dashboard\n\nQuestions about your order? Just reply to this email.`
    ),
  };
};

/** data: { name, order: { id, total }, items, cancelledBy: 'customer' | 'store' } */
const orderCancelled = ({ name, order, items = [], cancelledBy }) => {
  const title = `Order #${order.id} cancelled`;
  const why =
    cancelledBy === 'customer'
      ? `As you asked, your order <strong>#${order.id}</strong> has been cancelled.`
      : `Your order <strong>#${order.id}</strong> has been cancelled by the store.`;
  const whyText =
    cancelledBy === 'customer'
      ? `As you asked, your order #${order.id} has been cancelled.`
      : `Your order #${order.id} has been cancelled by the store.`;
  return {
    subject: `Your order #${order.id} has been cancelled`,
    html: layout({
      title,
      preheader: whyText,
      body:
        p(`Hi ${esc(firstName(name))},`) +
        p(`${why} Nothing will be delivered and you have nothing to pay.`) +
        (items.length ? itemsTable(items, order.total) : '') +
        button(`${siteUrl()}/shop`, 'Back to the shop') +
        small(cancelledBy === 'customer' ? 'Changed your mind? You can order again at any time.' : 'If you did not expect this, just reply to this email and we will help.'),
    }),
    text: textLayout(
      title,
      `Hi ${firstName(name)},\n\n${whyText} Nothing will be delivered and you have nothing to pay.\n\n${items.length ? `${itemsText(items, order.total)}\n\n` : ''}Back to the shop: ${siteUrl()}/shop\n\n${cancelledBy === 'customer' ? 'Changed your mind? You can order again at any time.' : 'If you did not expect this, just reply to this email and we will help.'}`
    ),
  };
};

/** data: { name, link, minutes } (the link is never stored, see email_log) */
const passwordReset = ({ name, link, minutes = 60 }) => {
  const title = 'Reset your password';
  return {
    subject: `Reset your ${storeName()} password`,
    html: layout({
      title,
      preheader: `This link works for ${minutes} minutes.`,
      body:
        p(`Hi ${esc(firstName(name))},`) +
        p(`Someone (hopefully you) asked to reset the password of your ${esc(storeName())} account. Click the button to choose a new one. The link works <strong>once</strong>, for <strong>${minutes} minutes</strong>.`) +
        button(link, 'Choose a new password') +
        small(`If the button does not work, copy this address into your browser:<br><span style="word-break:break-all">${esc(link)}</span>`) +
        small('If you did not ask for this, ignore this email: your password stays the same.'),
    }),
    text: textLayout(
      title,
      `Hi ${firstName(name)},\n\nSomeone (hopefully you) asked to reset the password of your ${storeName()} account. Open this link to choose a new one. It works once, for ${minutes} minutes:\n\n${link}\n\nIf you did not ask for this, ignore this email: your password stays the same.`
    ),
  };
};

/** data: { customer: { name, email, phone }, order, items } -> to STORE_EMAIL */
const adminNewOrder = ({ customer = {}, order, items }) => {
  const title = `New order #${order.id}`;
  const info = [
    ['Customer', customer.name],
    ['Email', customer.email],
    ['Phone', order.phone || customer.phone],
    ['Delivery address', order.shipping_address],
    ['Payment', 'Cash on delivery'],
  ];
  return {
    subject: `New order #${order.id}: ${money(order.total)} from ${customer.name || 'a customer'}`,
    html: layout({
      title,
      preheader: `${money(order.total)} from ${customer.name || 'a customer'}.`,
      body:
        p(`A new order was placed on ${esc(storeName())}.`) +
        itemsTable(items, order.total) +
        infoBox(info) +
        button(`${siteUrl()}/admin?tab=orders`, 'Open the orders'),
    }),
    text: textLayout(
      title,
      `A new order was placed on ${storeName()}.\n\n${itemsText(items, order.total)}\n\n${infoText(info)}\n\nOpen the orders: ${siteUrl()}/admin?tab=orders`
    ),
  };
};

export const TEMPLATES = {
  welcome,
  order_received: orderReceived,
  order_status: orderStatus,
  order_cancelled: orderCancelled,
  password_reset: passwordReset,
  admin_new_order: adminNewOrder,
};

export const KIND_LABELS = {
  welcome: 'Welcome',
  order_received: 'Order received',
  order_status: 'Order status changed',
  order_cancelled: 'Order cancelled',
  password_reset: 'Password reset',
  admin_new_order: 'New order (to store)',
};

/** { subject, html, text } for one kind of email. */
export const renderEmail = (kind, data) => {
  const template = TEMPLATES[kind];
  if (!template) throw new Error(`Unknown email kind: ${kind}`);
  return template(data);
};
