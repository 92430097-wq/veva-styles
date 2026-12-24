/**
 * Tests the Brevo e-mail code against a FAKE Brevo server on this computer.
 * Nothing leaves the computer: the fake server only records what it receives.
 *
 * Do not run directly: `npm test` runs it on the throwaway test database
 * (see scripts/runApiTests.js), after the API tests.
 *
 * Checks: the request Brevo receives (key header, sender, reply-to, HTML and
 * plain text), "sent" with Brevo's message id, a temporary error retried once
 * then "failed", "Resend" fixing a failed e-mail, a blocked-IP error with a
 * clear hint, and Brevo being unreachable. Signup/orders never wait for this.
 */
import http from 'node:http';

if (process.env.VEVA_TEST_RUN !== '1' || !/\/veva_test_\d+$/.test(process.env.DATABASE_URL || '')) {
  console.error('Run with "npm test" (throwaway database).');
  process.exit(1);
}

const PORT = 5098;
const FAKE_KEY = 'xkeysib-fake-key-for-tests-only';
const RECIPIENT = 'owner@veva-mock-recipient.dev'; // not a real domain; and the "server" is the fake one

// Configure before the app modules are loaded.
Object.assign(process.env, {
  NODE_ENV: 'development',
  NOTIFY_MODE: 'send',
  DEV_EMAIL_ALLOWLIST: RECIPIENT,
  EMAIL_PROVIDER: 'brevo',
  BREVO_API_KEY: FAKE_KEY,
  BREVO_API_BASE: `http://127.0.0.1:${PORT}`,
  EMAIL_FROM: 'elyasemaan285@gmail.com',
  EMAIL_FROM_NAME: 'Veva Styles',
  EMAIL_REPLY_TO: '',
});

// ---------- fake Brevo ----------
const received = [];
let replies = []; // queue of [status, body]; empty -> 201
const fake = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (d) => (raw += d));
  req.on('end', () => {
    received.push({ method: req.method, url: req.url, headers: req.headers, body: raw ? JSON.parse(raw) : null });
    if (req.url === '/v3/account') {
      const ok = req.headers['api-key'] === FAKE_KEY;
      res.writeHead(ok ? 200 : 401, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(ok ? { email: 'owner' } : { code: 'unauthorized', message: 'Key not found' }));
    }
    const [status, body] = replies.shift() || [201, { messageId: `<fake-${received.length}@smtp-relay.mailin.fr>` }];
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  });
});
await new Promise((r) => fake.listen(PORT, '127.0.0.1', r));

const { query } = await import('../src/db/pool.js');
const pool = (await import('../src/db/pool.js')).default;
const email = await import('../src/services/emailService.js');

let passed = 0;
let failed = 0;
const check = (label, ok, extra = '') => {
  if (ok) { passed += 1; console.log(`  PASS  ${label}`); } else { failed += 1; console.log(`  FAIL  ${label} ${extra}`); }
};

console.log('\nBrevo (fake server on this computer)');
const { rows: [user] } = await query(
  `INSERT INTO users (name, email, password_hash) VALUES ('Mock Owner', $1, 'x') RETURNING id, name, email, phone`,
  [RECIPIENT]
);

const provider = await email.checkProvider();
check('Startup key check works', provider.ok, provider.message);

// 1. Accepted
let row = await email.sendWelcomeEmail(user);
const sentReq = received.filter((r) => r.url === '/v3/smtp/email').at(-1);
check('Status "sent" with Brevo message id', row?.status === 'sent' && /^<fake-/.test(row?.provider_message_id || ''), JSON.stringify(row));
check('API key sent in the api-key header', sentReq?.headers['api-key'] === FAKE_KEY);
check('Sender is "Veva Styles" <EMAIL_FROM>', sentReq?.body.sender?.email === 'elyasemaan285@gmail.com' && sentReq?.body.sender?.name === 'Veva Styles');
check('Reply-to is the same address', sentReq?.body.replyTo?.email === 'elyasemaan285@gmail.com');
check('Recipient and subject', sentReq?.body.to?.[0]?.email === RECIPIENT && sentReq?.body.subject === 'Welcome to Veva Styles');
check('HTML and plain text versions both sent', /<html/i.test(sentReq?.body.htmlContent || '') && /Welcome, Mock!/.test(sentReq?.body.textContent || ''));
check('Tagged with the e-mail kind', sentReq?.body.tags?.[0] === 'welcome');

// 2. Temporary error twice -> retried once, then failed
replies = [[503, { code: 'internal', message: 'Service unavailable' }], [503, { code: 'internal', message: 'Service unavailable' }]];
const t0 = Date.now();
row = await email.sendWelcomeEmail(user);
check('Temporary error: retried once, then "failed"', row?.status === 'failed' && row?.attempts === 2, JSON.stringify({ s: row?.status, a: row?.attempts }));
check('Error message saved for the admin', /Brevo 503/.test(row?.error || ''), row?.error);
check('Retry waited about 2 seconds', Date.now() - t0 >= 1900);

// 3. Resend from admin -> sent, same row
const failedId = row.id;
row = await email.resendEmail(failedId);
check('Resend: same log row is now "sent"', row?.id === failedId && row?.status === 'sent' && row?.attempts === 3 && row?.error === null, JSON.stringify(row));

// 4. Blocked IP -> failed, not retried, clear hint
replies = [[401, { code: 'unauthorized', message: 'We have detected you are using an unrecognised IP address 203.0.113.9' }]];
row = await email.sendWelcomeEmail(user);
check('Blocked IP: "failed" without retry', row?.status === 'failed' && row?.attempts === 1);
check('Blocked IP: hint names Brevo > Authorised IPs', /Authorised IPs/.test(row?.error || ''), row?.error);

// 5. Brevo unreachable -> failed after a retry, nothing thrown
await new Promise((r) => fake.close(r));
row = await email.sendWelcomeEmail(user);
check('Brevo unreachable: "failed", nothing crashes', row?.status === 'failed' && /Cannot reach Brevo/.test(row?.error || ''), row?.error);

// 6. Order e-mails and the admin copy render and are logged
const { rows: [order] } = await query(
  `INSERT INTO orders (user_id, total, shipping_address, phone) VALUES ($1, 10, 'Somewhere, Beirut', '+96170000000') RETURNING *`,
  [user.id]
);
row = await email.sendOrderReceivedEmail(user, order, [{ name: 'Shirt', size: 'M', quantity: 1, unit_price: 10 }]);
check('Order e-mail failure is logged (Brevo still down)', row?.status === 'failed' && row?.order_id === order.id);

const { rows: logged } = await query("SELECT COUNT(*)::int AS n FROM email_log WHERE to_email = $1", [RECIPIENT]);
check('Every attempt is in email_log', logged[0].n === 5, `got ${logged[0].n}`);

await pool.end();
console.log(`\nBrevo: ${passed} passed, ${failed} failed (all requests went to the fake server: ${received.length})`);
process.exit(failed === 0 ? 0 : 1);
