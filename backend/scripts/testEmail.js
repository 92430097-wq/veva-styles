/**
 * Checks the SMTP settings in backend/.env and, only when asked, sends ONE
 * test e-mail to the store owner's address.
 *   npm run test:email              check settings + login, send nothing
 *   npm run test:email -- --send    also send one e-mail to the first address
 *                                   in DEV_EMAIL_ALLOWLIST (elyasemaan285@gmail.com)
 *
 * Steps: 1) show the settings (never the password itself)
 *        2) transporter.verify()  -> connects and logs in to the SMTP server
 *        3) with --send only: send a test e-mail to the owner's address
 * On failure it prints the exact error plus a hint on how to fix it.
 */
import config from '../src/config/env.js';
import nodemailer from 'nodemailer';
import { isTestAddress } from '../src/services/deliveryGuard.js';

const { host, port, secure, user, pass, from } = config.smtp;
const shouldSend = process.argv.includes('--send');
const recipient = config.notify.devAllowlist[0];

console.log('SMTP settings loaded from .env:');
console.log(`  SMTP_HOST   = ${host || '(empty)'}`);
console.log(`  SMTP_PORT   = ${port}`);
console.log(`  SMTP_SECURE = ${secure}`);
console.log(`  SMTP_USER   = ${user || '(empty)'}`);
console.log(`  SMTP_PASS   = ${pass ? `(${pass.length} characters, hidden)` : '(empty)'}`);
console.log(`  SMTP_FROM   = ${from}\n`);

if (!host || !user || !pass) {
  console.error('SMTP_HOST, SMTP_USER and SMTP_PASS must all be set in backend/.env');
  process.exit(1);
}

/** Explain the most common SMTP errors in plain words. */
const hintFor = (err) => {
  if (err.responseCode === 535 || err.code === 'EAUTH') {
    return [
      'AUTHENTICATION FAILED: Gmail rejected the username/password.',
      'Gmail needs a 16-character App Password, not your normal Gmail password:',
      '  1. Turn on 2-Step Verification: https://myaccount.google.com/security',
      '  2. Create an App Password:      https://myaccount.google.com/apppasswords',
      '  3. Put the 16 letters in SMTP_PASS (spaces removed), restart the server.',
    ].join('\n');
  }
  if (['ETIMEDOUT', 'ECONNREFUSED', 'ECONNECTION', 'ESOCKET'].includes(err.code)) {
    return 'CONNECTION PROBLEM: the SMTP port may be blocked. Try SMTP_PORT=465 with SMTP_SECURE=true.';
  }
  if (err.code === 'EDNS' || err.code === 'ENOTFOUND') {
    return 'HOST NOT FOUND: check SMTP_HOST (for Gmail: smtp.gmail.com) and your internet connection.';
  }
  return 'Unexpected error, see the details above.';
};

const transporter = nodemailer.createTransport({
  host,
  port,
  secure,
  auth: { user, pass },
  connectionTimeout: 15000,
});

try {
  console.log('1) Verifying connection and login...');
  await transporter.verify();
  console.log('   OK: connected and logged in.\n');

  if (!shouldSend) {
    console.log('2) No e-mail sent. Run "npm run test:email -- --send" to send one test e-mail.');
    process.exit(0);
  }
  if (!recipient || isTestAddress(recipient)) {
    console.error('DEV_EMAIL_ALLOWLIST has no real address to send the test to.');
    process.exit(1);
  }
  console.log(`2) Sending ONE test e-mail to ${recipient}...`);
  const info = await transporter.sendMail({
    from,
    to: recipient,
    subject: 'Veva Styles SMTP test',
    text: 'If you can read this, e-mail notifications are working.',
  });
  console.log(`   OK: sent. Message id: ${info.messageId}`);
  console.log(`   Server response: ${info.response}`);
  process.exit(0);
} catch (err) {
  console.error('\nFAILED');
  console.error(`  code:         ${err.code}`);
  console.error(`  responseCode: ${err.responseCode ?? '-'}`);
  console.error(`  message:      ${err.message}\n`);
  console.error(hintFor(err));
  process.exit(1);
}
