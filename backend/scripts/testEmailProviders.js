/**
 * Tests the Gmail and Brevo email code against FAKE Google and Brevo servers
 * on this computer. Nothing leaves the computer: the fake servers only record
 * what they receive.
 *
 * Do not run directly: `npm test` runs it on the throwaway test database
 * (see scripts/runApiTests.js), after the API tests.
 */
import http from 'node:http';

if (process.env.VEVA_TEST_RUN !== '1' || !/\/veva_test_\d+$/.test(process.env.DATABASE_URL || '')) {
  console.error('Run with "npm test" (throwaway database).');
  process.exit(1);
}

const PORT = 5098;
const FAKE = `http://127.0.0.1:${PORT}`;
const FAKE_BREVO_KEY = 'xkeysib-fake-key-for-tests-only';
const RECIPIENT = 'owner@veva-mock-recipient.dev'; // not a real domain, and the "servers" are fake
const SENDER = 'elyasemaan285@gmail.com';

// Configure before the app modules are loaded.
Object.assign(process.env, {
  NODE_ENV: 'development',
  NOTIFY_MODE: 'send',
  DEV_EMAIL_ALLOWLIST: RECIPIENT,
  EMAIL_PROVIDER: 'brevo',
  BREVO_API_KEY: FAKE_BREVO_KEY,
  BREVO_API_BASE: FAKE,
  GOOGLE_API_BASE: FAKE,
  GMAIL_CLIENT_ID: 'fake-client-id.apps.googleusercontent.com',
  GMAIL_CLIENT_SECRET: 'fake-client-secret',
  GMAIL_REFRESH_TOKEN: 'fake-refresh-token',
  GMAIL_DAILY_LIMIT: '400',
  EMAIL_FROM: SENDER,
  EMAIL_FROM_NAME: 'Veva Styles',
  EMAIL_REPLY_TO: '',
});

// ---------- fake Brevo + fake Google ----------
const received = [];
let brevoReplies = []; // queue of [status, body]
let tokenReplies = [];
let gmailReplies = [];
let tokenCount = 0;
let gmailCount = 0;
const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.send';

const fake = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (d) => (raw += d));
  req.on('end', () => {
    const entry = { url: req.url, headers: req.headers, raw };
    received.push(entry);
    const reply = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.url === '/v3/account') {
      return reply(req.headers['api-key'] === FAKE_BREVO_KEY ? 200 : 401, { email: 'owner' });
    }
    if (req.url === '/v3/smtp/email') {
      const [status, body] = brevoReplies.shift() || [201, { messageId: `<fake-${received.length}@smtp-relay.mailin.fr>` }];
      return reply(status, body);
    }
    if (req.url === '/token') {
      tokenCount += 1;
      entry.form = Object.fromEntries(new URLSearchParams(raw));
      const [status, body] = tokenReplies.shift() || [200, { access_token: `ya29.fake-${tokenCount}`, expires_in: 3599, scope: GMAIL_SCOPE, token_type: 'Bearer' }];
      return reply(status, body);
    }
    if (req.url === '/gmail/v1/users/me/messages/send') {
      gmailCount += 1;
      entry.body = JSON.parse(raw || '{}');
      const [status, body] = gmailReplies.shift() || [200, { id: `gmail-msg-${gmailCount}`, threadId: 't', labelIds: ['SENT'] }];
      return reply(status, body);
    }
    return reply(404, {});
  });
});
await new Promise((r) => fake.listen(PORT, '127.0.0.1', r));

const { query } = await import('../src/db/pool.js');
const pool = (await import('../src/db/pool.js')).default;
const config = (await import('../src/config/env.js')).default;
const email = await import('../src/services/emailService.js');
const { listEmails } = await import('../src/controllers/emailLogController.js');

let passed = 0;
let failed = 0;
const check = (label, ok, extra = '') => {
  if (ok) { passed += 1; console.log(`  PASS  ${label}`); } else { failed += 1; console.log(`  FAIL  ${label} ${extra}`); }
};
const adminView = async () => {
  let out;
  await listEmails({ query: {} }, { json: (d) => { out = d; } });
  return out;
};

const { rows: [user] } = await query(
  `INSERT INTO users (name, email, password_hash) VALUES ('Mock Owner', $1, 'x') RETURNING id, name, email, phone`,
  [RECIPIENT]
);

/* ================================================================== */
console.log('\nGmail API (fake Google on this computer)');
config.email.provider = 'gmail';

const gmailCheck = await email.checkProvider();
check('Startup check: Google access works', gmailCheck.ok, gmailCheck.message);
const tokenReq = received.find((r) => r.url === '/token');
check('Token request uses the refresh token, client id and secret',
  tokenReq?.form.grant_type === 'refresh_token' && tokenReq?.form.refresh_token === 'fake-refresh-token' &&
  tokenReq?.form.client_id === 'fake-client-id.apps.googleusercontent.com' && tokenReq?.form.client_secret === 'fake-client-secret');

// 1. Accepted
let row = await email.sendWelcomeEmail(user);
const sendReq = received.filter((r) => r.url === '/gmail/v1/users/me/messages/send').at(-1);
const mime = Buffer.from(sendReq?.body?.raw || '', 'base64url').toString('utf8');
check('Status "sent" with the Gmail message id', row?.status === 'sent' && row?.provider === 'gmail' && row?.provider_message_id === 'gmail-msg-1', JSON.stringify(row));
check('Access token sent as Bearer', /^Bearer ya29\.fake-/.test(sendReq?.headers.authorization || ''));
check('From: "Veva Styles" <elyasemaan285@gmail.com>', /^From: Veva Styles <elyasemaan285@gmail\.com>$/m.test(mime));
check('Reply-To is the same address', /^Reply-To: elyasemaan285@gmail\.com$/m.test(mime));
check('To and Subject', /^To: Mock Owner <owner@veva-mock-recipient\.dev>$/m.test(mime) && /^Subject: Welcome to Veva Styles$/m.test(mime));
check('Plain text and HTML parts', /multipart\/alternative/.test(mime) && /Content-Type: text\/plain/.test(mime) && /Content-Type: text\/html/.test(mime));

// 2. Access token is reused (no new sign-in for every email)
const tokensBefore = tokenCount;
await email.sendWelcomeEmail(user);
check('Access token reused for the next email', tokenCount === tokensBefore);

// 3. Expired access token -> new token, then sent
gmailReplies = [[401, { error: { code: 401, message: 'Invalid Credentials', status: 'UNAUTHENTICATED' } }]];
row = await email.sendWelcomeEmail(user);
check('Expired access token: renewed and sent', row?.status === 'sent' && tokenCount === tokensBefore + 1, JSON.stringify(row));

// 4. Temporary error twice -> retried once, failed; then Resend -> sent
gmailReplies = [[503, { error: { code: 503, message: 'Backend Error' } }], [503, { error: { code: 503, message: 'Backend Error' } }]];
row = await email.sendWelcomeEmail(user);
check('Temporary error: retried once, then "failed"', row?.status === 'failed' && row?.attempts === 2 && /Gmail 503/.test(row?.error || ''), JSON.stringify({ s: row?.status, a: row?.attempts, e: row?.error }));
row = await email.resendEmail(row.id);
check('Resend: same row is now "sent"', row?.status === 'sent' && row?.attempts === 3 && row?.error === null);

// 5. Google's own daily limit
gmailReplies = [[429, { error: { code: 429, message: 'Daily user sending limit exceeded.', errors: [{ reason: 'dailyLimitExceeded', domain: 'usageLimits' }] } }]];
row = await email.sendWelcomeEmail(user);
check('Google daily limit: "failed", not retried, clear message',
  row?.status === 'failed' && row?.attempts === 1 && row?.error?.startsWith('Gmail daily limit reached:'), row?.error);
let view = await adminView();
check('Admin > Emails shows the daily-limit warning', view.providerProblem?.error?.startsWith('Gmail daily limit reached:'));
check('Admin > Emails shows Gmail usage', view.usage?.provider === 'gmail' && view.usage?.sentLast24h === 4 && view.usage?.dailyLimit === 400, JSON.stringify(view.usage));

// 6. Our own cap (GMAIL_DAILY_LIMIT): Google is not even asked
const sendsBefore = gmailCount;
config.email.gmail.dailyLimit = 4;
row = await email.sendWelcomeEmail(user);
check('Own daily cap: "failed" without calling Gmail',
  row?.status === 'failed' && gmailCount === sendsBefore && /GMAIL_DAILY_LIMIT=4/.test(row?.error || ''), row?.error);
config.email.gmail.dailyLimit = 400;

// 7. A successful email clears the warning
await email.sendWelcomeEmail(user);
view = await adminView();
check('Warning disappears after the next successful email', view.providerProblem === null);

// 8. Access revoked (refresh token no longer valid)
gmailReplies = [[401, { error: { code: 401, message: 'Invalid Credentials' } }]];
tokenReplies = [[400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }]];
row = await email.sendWelcomeEmail(user);
check('Access revoked: "failed", not retried, tells what to do',
  row?.status === 'failed' && row?.attempts === 1 && row?.error?.startsWith('Google access revoked:') && /GMAIL_REFRESH_TOKEN/.test(row?.error), row?.error);
view = await adminView();
check('Admin > Emails shows the "access revoked" warning', view.providerProblem?.error?.startsWith('Google access revoked:'));
const revokedCheck = (tokenReplies = [[400, { error: 'invalid_grant' }]], await email.checkProvider());
check('Startup check reports the revoked access', !revokedCheck.ok && revokedCheck.message.startsWith('Google access revoked:'));

// 9. Wrong client id / secret, and a token without gmail.send
tokenReplies = [[401, { error: 'invalid_client', error_description: 'The OAuth client was not found.' }]];
row = await email.sendWelcomeEmail(user);
check('Wrong client id/secret: clear message', row?.status === 'failed' && row?.error?.startsWith('Google settings wrong:'), row?.error);
tokenReplies = [[200, { access_token: 'ya29.other', expires_in: 3599, scope: 'https://www.googleapis.com/auth/gmail.readonly' }]];
row = await email.sendWelcomeEmail(user);
check('Token without gmail.send: refused before sending', row?.status === 'failed' && /gmail\.send/.test(row?.error || ''), row?.error);

// 10. Secrets never end up in the log table
const { rows: dump } = await query('SELECT row_to_json(email_log)::text AS j FROM email_log');
const allText = dump.map((r) => r.j).join('\n');
check('No token or client secret stored in email_log', !/fake-refresh-token|fake-client-secret|ya29\./.test(allText));

/* ================================================================== */
console.log('\nBrevo (fake Brevo on this computer)');
config.email.provider = 'brevo';

const brevoCheck = await email.checkProvider();
check('Startup key check works', brevoCheck.ok, brevoCheck.message);
row = await email.sendWelcomeEmail(user);
const brevoReq = received.filter((r) => r.url === '/v3/smtp/email').at(-1);
const brevoBody = JSON.parse(brevoReq?.raw || '{}');
check('Status "sent" with Brevo message id', row?.status === 'sent' && /^<fake-/.test(row?.provider_message_id || ''), JSON.stringify(row));
check('API key in the api-key header', brevoReq?.headers['api-key'] === FAKE_BREVO_KEY);
check('Sender, reply-to, HTML and plain text',
  brevoBody.sender?.email === SENDER && brevoBody.sender?.name === 'Veva Styles' && brevoBody.replyTo?.email === SENDER &&
  /<html/i.test(brevoBody.htmlContent || '') && /Welcome, Mock!/.test(brevoBody.textContent || ''));
brevoReplies = [[503, { code: 'internal', message: 'Service unavailable' }], [503, { code: 'internal', message: 'Service unavailable' }]];
row = await email.sendWelcomeEmail(user);
check('Temporary error: retried once, then "failed"', row?.status === 'failed' && row?.attempts === 2);
row = await email.resendEmail(row.id);
check('Resend: same row is now "sent"', row?.status === 'sent' && row?.attempts === 3);
brevoReplies = [[401, { code: 'unauthorized', message: 'We have detected you are using an unrecognised IP address 203.0.113.9' }]];
row = await email.sendWelcomeEmail(user);
check('Blocked IP: "failed" without retry, with a hint', row?.status === 'failed' && row?.attempts === 1 && /Authorised IPs/.test(row?.error || ''));

/* ================================================================== */
console.log('\nProvider unreachable');
await new Promise((r) => fake.close(r));
config.email.provider = 'gmail';
row = await email.sendWelcomeEmail(user);
check('Gmail unreachable: "failed", nothing crashes', row?.status === 'failed' && /Cannot reach (Gmail|Google)/.test(row?.error || ''), row?.error);
const { rows: [order] } = await query(
  `INSERT INTO orders (user_id, total, shipping_address, phone) VALUES ($1, 10, 'Somewhere, Andaket, Akkar', '+96170000000') RETURNING *`,
  [user.id]
);
row = await email.sendOrderReceivedEmail(user, order, [{ name: 'Shirt', size: 'M', quantity: 1, unit_price: 10 }]);
check('Order email failure is logged against the order', row?.status === 'failed' && row?.order_id === order.id);

await pool.end();
console.log(`\nEmail providers: ${passed} passed, ${failed} failed (requests to the fake servers: ${received.length})`);
process.exit(failed === 0 ? 0 : 1);
