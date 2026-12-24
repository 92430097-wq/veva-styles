/**
 * Renders every store email with sample data, without sending anything and
 * without a database.
 *
 *   npm run email:preview            -> backend/email-previews/index.html
 *
 * Each email is written as .html and .txt (the plain text version). Open
 * index.html in a browser: it shows every email at phone and desktop width.
 * The folder is in .gitignore.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Use the production look (links to the live site) for the preview.
process.env.FRONTEND_URL ||= 'https://veva-styles.onrender.com';
process.env.STORE_EMAIL ||= 'elyasemaan285@gmail.com';
process.env.STORE_ADDRESS ||= 'Andaket, Akkar, Lebanon';

const { renderEmail, KIND_LABELS, esc } = await import('../src/services/emailTemplates.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(__dirname, '..', 'email-previews');
fs.mkdirSync(OUT, { recursive: true });

const items = [
  { name: 'Oxford Cotton Shirt', size: 'L', quantity: 2, unit_price: 49.9 },
  { name: 'Slim Fit Chinos', size: '32', quantity: 1, unit_price: 59 },
  { name: 'Bifold Leather Wallet', size: '', quantity: 1, unit_price: 35 },
];
const order = {
  id: 1024,
  total: 193.8,
  status: 'pending',
  shipping_address: 'Main Road, near the church, Andaket, Akkar',
  phone: '+961 70 123 456',
};
const name = 'Karim Haddad';

const samples = [
  ['welcome', { name }],
  ['order_received', { name, order, items }],
  ['order_status', { name, order: { ...order, status: 'processing' }, status: 'processing' }],
  ['order_status', { name, order: { ...order, status: 'shipped' }, status: 'shipped' }, 'order_status_shipped'],
  ['order_status', { name, order: { ...order, status: 'delivered' }, status: 'delivered' }, 'order_status_delivered'],
  ['order_cancelled', { name, order, items, cancelledBy: 'customer' }],
  ['order_cancelled', { name, order, items, cancelledBy: 'store' }, 'order_cancelled_by_store'],
  ['password_reset', { name, link: 'https://veva-styles.onrender.com/reset-password#token=EXAMPLE-ONLY-not-a-real-link-000000000000', minutes: 60 }],
  ['admin_new_order', { customer: { name, email: 'karim@example.com', phone: '+961 70 123 456' }, order, items }],
];

const cards = [];
for (const [kind, data, fileName = kind] of samples) {
  const email = renderEmail(kind, data);
  fs.writeFileSync(path.join(OUT, `${fileName}.html`), email.html);
  fs.writeFileSync(path.join(OUT, `${fileName}.txt`), email.text);
  cards.push(`
  <section>
    <h2>${esc(KIND_LABELS[kind])}${fileName !== kind ? ` <small>(${esc(fileName.replace(/^.*?_(by_)?/, '').replace('_', ' '))})</small>` : ''}</h2>
    <p class="subject"><b>Subject:</b> ${esc(email.subject)}</p>
    <div class="row">
      <figure><figcaption>Phone (375px)</figcaption><iframe src="${fileName}.html" style="width:375px"></iframe></figure>
      <figure><figcaption>Desktop</figcaption><iframe src="${fileName}.html" style="width:680px"></iframe></figure>
      <figure><figcaption>Plain text</figcaption><pre>${esc(email.text)}</pre></figure>
    </div>
  </section>`);
}

fs.writeFileSync(
  path.join(OUT, 'index.html'),
  `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Veva Styles email previews</title>
<style>
 body{font-family:Arial,sans-serif;background:#ddd;margin:0;padding:20px;color:#2B1D14}
 h1{font-family:Georgia,serif} section{background:#fff;border-radius:8px;padding:16px;margin:0 0 24px}
 h2{margin:0 0 6px;font-family:Georgia,serif} small{color:#6D5D50;font-weight:normal}
 .subject{margin:0 0 12px} .row{display:flex;gap:16px;flex-wrap:wrap;align-items:flex-start}
 figure{margin:0} figcaption{font-size:12px;color:#666;margin-bottom:4px}
 iframe{height:820px;border:1px solid #ccc;background:#fff}
 pre{width:380px;height:800px;overflow:auto;white-space:pre-wrap;font-size:12px;background:#fafafa;border:1px solid #ccc;padding:10px;margin:0}
</style></head><body>
<h1>Veva Styles email previews</h1>
<p>Sample data only. Nothing was sent.</p>
${cards.join('\n')}
</body></html>`
);

console.log(`Wrote ${samples.length} emails (.html + .txt) and index.html to ${OUT}`);
