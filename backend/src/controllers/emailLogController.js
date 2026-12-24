/**
 * Admin > Emails: every email the store tried to send, and "Resend".
 */
import { query } from '../db/pool.js';
import ApiError from '../utils/ApiError.js';
import config from '../config/env.js';
import { resendEmail, ResendError, PROBLEM_PREFIXES, gmailSentLast24h } from '../services/emailService.js';
import { KIND_LABELS } from '../services/emailTemplates.js';

const PAGE_SIZE = 25;
const COLUMNS = `id, kind, to_email, subject, user_id, order_id, status, provider,
                 provider_message_id, error, attempts, created_at, last_attempt_at, sent_at`;

/** GET /api/admin/emails?status=failed|skipped|sent|problems&kind=&page= */
export const listEmails = async (req, res) => {
  const { status, kind } = req.query;
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const params = [];
  const conditions = [];
  if (status === 'problems') conditions.push("status IN ('failed', 'skipped')");
  else if (['pending', 'sent', 'failed', 'skipped'].includes(status)) {
    params.push(status);
    conditions.push(`status = $${params.length}`);
  }
  if (typeof kind === 'string' && KIND_LABELS[kind]) {
    params.push(kind);
    conditions.push(`kind = $${params.length}`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const [list, count, summary] = await Promise.all([
    query(
      `SELECT ${COLUMNS} FROM email_log ${where}
       ORDER BY created_at DESC, id DESC
       LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
      params
    ),
    query(`SELECT COUNT(*)::int AS n FROM email_log ${where}`, params),
    query(
      "SELECT status, COUNT(*)::int AS n FROM email_log WHERE created_at > NOW() - INTERVAL '7 days' GROUP BY status"
    ),
  ]);

  // A provider problem (Google access revoked, daily limit, wrong settings)
  // is shown as a warning until an email is sent successfully again.
  const problem = await query(
    `SELECT error, created_at FROM email_log
      WHERE status = 'failed' AND (${PROBLEM_PREFIXES.map((_, i) => `error LIKE $${i + 1}`).join(' OR ')})
        AND created_at > COALESCE((SELECT MAX(sent_at) FROM email_log WHERE status = 'sent'), 'epoch')
        AND created_at > NOW() - INTERVAL '7 days'
      ORDER BY created_at DESC LIMIT 1`,
    PROBLEM_PREFIXES.map((p) => `${p}%`)
  );
  const usage = config.email.provider === 'gmail'
    ? { provider: 'gmail', sentLast24h: await gmailSentLast24h(), dailyLimit: config.email.gmail.dailyLimit }
    : { provider: config.email.provider };

  const total = count.rows[0].n;
  res.json({
    providerProblem: problem.rows[0] || null,
    usage,
    emails: list.rows,
    kinds: KIND_LABELS,
    lastSevenDays: Object.fromEntries(summary.rows.map((r) => [r.status, r.n])),
    pagination: { page, limit: PAGE_SIZE, total, totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)) },
  });
};

/** POST /api/admin/emails/:id/resend */
export const resendEmailById = async (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id < 1) throw ApiError.badRequest('Invalid email id.');
  let row;
  try {
    row = await resendEmail(id);
  } catch (err) {
    if (err instanceof ResendError && err.message === 'not_found') throw ApiError.notFound('Email not found.');
    if (err instanceof ResendError && err.message === 'password_reset') {
      throw ApiError.badRequest(
        'Password-reset links work only once and are never stored. Ask the customer to use "Forgot your password?" again.'
      );
    }
    throw err;
  }
  if (!row) throw ApiError.badRequest('This email could not be built again.');
  const { data: _data, ...email } = row;
  res.json({ email });
};
