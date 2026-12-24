/**
 * SMS notifications through the Twilio REST API, using the built-in fetch
 * (no Twilio SDK needed).
 * Optional: if the TWILIO_* variables are empty, SMS are skipped with a log line.
 */
import config from '../config/env.js';
import { smsDecision } from './deliveryGuard.js';

const { accountSid, authToken, fromNumber } = config.twilio;
const isEnabled = Boolean(accountSid && authToken && fromNumber);

if (!isEnabled) {
  console.log('[sms] Twilio is not configured: SMS notifications are disabled.');
}

/** Send one SMS. Never throws; returns true on success. */
export const sendSms = async (to, body) => {
  const decision = smsDecision();
  if (!decision.send) {
    console.log(`[sms] Not sent (${decision.reason}): to ${to}: ${body}`);
    return false;
  }
  if (!isEnabled) {
    console.log(`[sms] Skipped SMS to ${to} (Twilio not configured)`);
    return false;
  }
  if (!to) {
    console.log('[sms] Skipped SMS: no phone number');
    return false;
  }

  try {
    const url = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        // Twilio uses HTTP Basic auth: base64("AccountSid:AuthToken")
        Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ To: to, From: fromNumber, Body: body }),
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      console.error(`[sms] Twilio error (${response.status}):`, data.message || response.statusText);
      return false;
    }
    console.log(`[sms] Sent SMS to ${to}`);
    return true;
  } catch (err) {
    console.error('[sms] Failed to send SMS:', err.message);
    return false;
  }
};

export const sendOrderConfirmationSms = (phone, order) =>
  sendSms(phone, `Veva Styles: your order #${order.id} (total $${Number(order.total).toFixed(2)}) was received. Thank you!`);

export const sendOrderStatusSms = (phone, order) =>
  sendSms(phone, `Veva Styles: your order #${order.id} is now ${order.status}.`);
