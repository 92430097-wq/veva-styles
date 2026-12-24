/**
 * Checks the e-mail settings and, only when asked, sends ONE test e-mail to
 * the store owner's address.
 *
 *   npm run test:email              check the provider (Google access, Brevo key or SMTP login), send nothing
 *   npm run test:email -- --send    also send one "Welcome" e-mail to the first address
 *                                   in DEV_EMAIL_ALLOWLIST (elyasemaan285@gmail.com)
 *
 * Never prints a key or password, only its length.
 */
import config from '../src/config/env.js';
import { isTestAddress } from '../src/services/deliveryGuard.js';
import { checkProvider, sendDirect } from '../src/services/emailService.js';
import { renderEmail } from '../src/services/emailTemplates.js';

const shouldSend = process.argv.includes('--send');
const recipient = config.notify.devAllowlist[0];
const hidden = (v) => (v ? `(${v.length} characters, hidden)` : '(empty)');

const { provider, brevoApiKey, fromEmail, fromName, replyTo } = config.email;
console.log('E-mail settings:');
console.log(`  EMAIL_PROVIDER  = ${provider}`);
console.log(`  EMAIL_FROM      = ${fromName} <${fromEmail || '(empty)'}>`);
console.log(`  EMAIL_REPLY_TO  = ${replyTo || '(empty)'}`);
console.log(`  STORE_EMAIL     = ${config.store.email || '(empty)'}`);
if (provider === 'brevo') console.log(`  BREVO_API_KEY   = ${hidden(brevoApiKey)}`);
if (provider === 'gmail') {
  console.log(`  GMAIL_CLIENT_ID     = ${hidden(config.email.gmail.clientId)}`);
  console.log(`  GMAIL_CLIENT_SECRET = ${hidden(config.email.gmail.clientSecret)}`);
  console.log(`  GMAIL_REFRESH_TOKEN = ${hidden(config.email.gmail.refreshToken)}`);
}
if (provider === 'smtp') {
  console.log(`  SMTP_HOST       = ${config.smtp.host || '(empty)'}:${config.smtp.port}`);
  console.log(`  SMTP_USER       = ${config.smtp.user || '(empty)'}`);
  console.log(`  SMTP_PASS       = ${hidden(config.smtp.pass)}`);
}
console.log('');

console.log('1) Checking the provider (nothing is sent)...');
const check = await checkProvider();
console.log(`   ${check.ok ? 'OK' : 'FAILED'}: ${check.message}\n`);
if (!check.ok) process.exit(1);

if (!shouldSend) {
  console.log('2) No e-mail sent. Run "npm run test:email -- --send" to send one test e-mail.');
  process.exit(0);
}
if (!recipient || isTestAddress(recipient)) {
  console.error('DEV_EMAIL_ALLOWLIST has no real address to send the test to.');
  process.exit(1);
}

console.log(`2) Sending ONE test e-mail to ${recipient}...`);
const email = renderEmail('welcome', { name: 'Test' });
const result = await sendDirect({
  to: recipient,
  subject: `[Test] ${email.subject}`,
  html: email.html,
  text: email.text,
  tags: ['test'],
});
if (result.ok) {
  console.log(`   OK: accepted by ${provider}. Message id: ${result.messageId || '-'}`);
  process.exit(0);
}
console.error(`   FAILED: ${result.error}`);
process.exit(1);
