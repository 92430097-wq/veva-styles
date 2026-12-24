/**
 * One place that decides which notifications go out for each event.
 * Functions here are "fire and forget": controllers call them without `await`,
 * so a slow or broken e-mail / SMS provider never delays or breaks the API
 * response. Every e-mail is recorded in email_log (Admin > Emails).
 */
import {
  sendWelcomeEmail,
  sendOrderReceivedEmail,
  sendAdminNewOrderEmail,
  sendOrderStatusEmail,
  sendOrderCancelledEmail,
  sendPasswordResetEmail,
} from './emailService.js';
import { sendOrderConfirmationSms, sendOrderStatusSms } from './smsService.js';

/** Run notification tasks in the background; one failing never stops the others. */
const background = (...tasks) => {
  for (const task of tasks) {
    Promise.resolve()
      .then(task)
      .catch((err) => console.error('[notify] Notification failed:', err.message));
  }
};

export const notifySignup = (user) => background(() => sendWelcomeEmail(user));

export const notifyOrderCreated = (user, order, items) =>
  background(
    () => sendOrderReceivedEmail(user, order, items),
    () => sendAdminNewOrderEmail(user, order, items),
    () => sendOrderConfirmationSms(order.phone, order)
  );

/** cancelledBy: 'customer' (the customer cancelled) or 'store' (an admin changed the status). */
export const notifyOrderStatusChanged = (user, order, changedBy = 'store') =>
  background(
    () =>
      order.status === 'cancelled'
        ? sendOrderCancelledEmail(user, order, order.items || [], changedBy)
        : sendOrderStatusEmail(user, order),
    () => sendOrderStatusSms(order.phone, order)
  );

export const notifyPasswordReset = (user, link, minutes) =>
  background(() => sendPasswordResetEmail(user, link, minutes));
