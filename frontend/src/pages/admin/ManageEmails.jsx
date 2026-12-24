/**
 * Admin > Emails: every email the store tried to send.
 *   sent    = accepted by the email provider (Brevo)
 *   failed  = the provider refused it or could not be reached -> "Resend"
 *   skipped = not sent on purpose (log-only mode, test address, no provider)
 * Password-reset emails cannot be resent (the link is single-use and never stored).
 */
import { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../../api/api';
import { useToast } from '../../context/ToastContext';
import Loader from '../../components/Loader';
import EmptyState from '../../components/EmptyState';
import Pagination from '../../components/Pagination';
import { formatDateTime } from '../../utils/format';

const STATUS_STYLE = {
  sent: ['bg-success', 'bi-check2-circle', 'Sent'],
  failed: ['bg-danger', 'bi-x-octagon', 'Failed'],
  skipped: ['bg-secondary', 'bi-slash-circle', 'Not sent'],
  pending: ['bg-warning text-dark', 'bi-hourglass-split', 'Sending'],
};

const FILTERS = [
  ['', 'All'],
  ['problems', 'Failed / not sent'],
  ['sent', 'Sent'],
];

export default function ManageEmails() {
  const toast = useToast();
  const [data, setData] = useState({ emails: [], kinds: {}, lastSevenDays: {}, pagination: { page: 1, totalPages: 1 } });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    adminApi
      .emails({ status, page })
      .then((d) => { setData(d); setError(''); })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [status, page]);

  useEffect(load, [load]);

  const resend = async (email) => {
    if (email.status === 'sent' && !window.confirm(`This email was already sent to ${email.to_email}. Send it again?`)) return;
    setBusyId(email.id);
    try {
      const { email: updated } = await adminApi.resendEmail(email.id);
      setData((d) => ({ ...d, emails: d.emails.map((e) => (e.id === updated.id ? updated : e)) }));
      if (updated.status === 'sent') toast.success(`Sent again to ${updated.to_email}.`);
      else toast.error(`Not sent: ${updated.error || updated.status}`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const week = data.lastSevenDays || {};

  return (
    <>
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
        <h1 className="h3 section-title mb-0">Emails</h1>
        <div className="btn-group btn-group-sm" role="group" aria-label="Filter emails">
          {FILTERS.map(([value, label]) => (
            <button
              key={value || 'all'}
              type="button"
              className={`btn ${status === value ? 'btn-primary' : 'btn-outline-primary'}`}
              onClick={() => { setStatus(value); setPage(1); }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <p className="small text-muted mb-3">
        Last 7 days: {week.sent || 0} sent, {week.failed || 0} failed, {week.skipped || 0} not sent.
        {data.usage?.provider === 'gmail' && (
          <> Sent through Gmail in the last 24 hours: <strong>{data.usage.sentLast24h} of {data.usage.dailyLimit}</strong>.</>
        )}
        {' '}"Sent" means {data.usage?.provider === 'gmail' ? 'Gmail' : 'the email provider'} accepted it
        {data.usage?.provider === 'gmail' ? ' (you can see it in your Gmail "Sent" folder).' : '.'}
      </p>
      {data.providerProblem && (
        <div className="alert alert-danger" role="alert">
          <i className="bi bi-exclamation-octagon me-2" />
          <strong>Emails are not going out.</strong> {data.providerProblem.error}
          <div className="small mt-1">Since {formatDateTime(data.providerProblem.created_at)}. After fixing it, use <strong>Resend</strong> on the failed emails.</div>
        </div>
      )}

      {error && <div className="alert alert-danger">{error}</div>}
      {loading ? (
        <Loader label="Loading emails..." />
      ) : data.emails.length === 0 ? (
        <EmptyState icon="bi-envelope" title={status ? 'No emails with this status' : 'No emails yet'} />
      ) : (
        <div className="card">
          <div className="table-responsive">
            <table className="table table-hover mb-0 align-middle">
              <thead>
                <tr><th>Date</th><th>Email</th><th>To</th><th>Status</th><th className="text-end">Actions</th></tr>
              </thead>
              <tbody>
                {data.emails.map((e) => {
                  const [cls, icon, label] = STATUS_STYLE[e.status] || STATUS_STYLE.pending;
                  const canResend = e.kind !== 'password_reset';
                  return (
                    <tr key={e.id}>
                      <td className="small text-nowrap">{formatDateTime(e.created_at)}</td>
                      <td className="small">
                        <div className="fw-semibold">{data.kinds[e.kind] || e.kind}{e.order_id ? ` · order #${e.order_id}` : ''}</div>
                        <div className="text-muted">{e.subject}</div>
                      </td>
                      <td className="small text-break">{e.to_email}</td>
                      <td className="small">
                        <span className={`badge ${cls}`}><i className={`bi ${icon} me-1`} />{label}</span>
                        {e.attempts > 1 && <span className="text-muted ms-1">({e.attempts} tries)</span>}
                        {e.error && e.status !== 'sent' && <div className="text-muted mt-1" style={{ maxWidth: 320 }}>{e.error}</div>}
                      </td>
                      <td className="text-end text-nowrap">
                        <button
                          type="button"
                          className={`btn btn-sm ${e.status === 'failed' ? 'btn-primary' : 'btn-outline-secondary'}`}
                          disabled={!canResend || busyId === e.id}
                          onClick={() => resend(e)}
                          title={canResend ? 'Send this email again' : 'Reset links work once; the customer must ask for a new one'}
                          aria-label={`Resend email ${e.id}`}
                        >
                          {busyId === e.id ? <span className="spinner-border spinner-border-sm" /> : <i className="bi bi-arrow-repeat" />}
                          <span className="ms-1 d-none d-md-inline">Resend</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <Pagination page={page} totalPages={data.pagination.totalPages} onChange={setPage} />
    </>
  );
}
