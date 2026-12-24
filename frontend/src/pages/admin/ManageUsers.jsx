/**
 * Admin: list users, change roles, archive and restore users.
 * Archived users cannot log in; they and their orders are kept.
 * The admin's own row has its controls disabled (the server also blocks it).
 */
import { useCallback, useEffect, useState } from 'react';
import { usersApi } from '../../api/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import Loader from '../../components/Loader';
import EmptyState from '../../components/EmptyState';
import { ConfirmModal } from '../../components/Modal';
import ArchiveToggle from '../../components/ArchiveToggle';
import { formatDate } from '../../utils/format';

export default function ManageUsers() {
  const { user: me } = useAuth();
  const toast = useToast();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [view, setView] = useState('active'); // 'active' | 'archived'
  const [toArchive, setToArchive] = useState(null);
  const [archiving, setArchiving] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    usersApi
      .list({ archived: view })
      .then((d) => { setUsers(d.users); setError(''); })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [view]);

  useEffect(load, [load]);

  const changeRole = async (target, role) => {
    setBusyId(target.id);
    try {
      await usersApi.changeRole(target.id, role);
      setUsers((list) => list.map((u) => (u.id === target.id ? { ...u, role } : u)));
      toast.success(`${target.name} is now ${role === 'admin' ? 'an admin' : 'a customer'}.`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleArchive = async () => {
    setArchiving(true);
    try {
      await usersApi.archive(toArchive.id);
      setUsers((list) => list.filter((u) => u.id !== toArchive.id));
      toast.success(`${toArchive.name} was archived.`);
      setToArchive(null);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setArchiving(false);
    }
  };

  const handleRestore = async (target) => {
    setBusyId(target.id);
    try {
      await usersApi.restore(target.id);
      setUsers((list) => list.filter((u) => u.id !== target.id));
      toast.success(`${target.name} was restored and can log in again.`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <h1 className="h3 section-title mb-0">Users</h1>
        <ArchiveToggle value={view} onChange={setView} />
      </div>

      {error && <div className="alert alert-danger">{error}</div>}
      {loading ? (
        <Loader label="Loading users..." />
      ) : users.length === 0 ? (
        <EmptyState icon={view === 'archived' ? 'bi-archive' : 'bi-people'} title={view === 'archived' ? 'No archived users' : 'No users'} />
      ) : (
        <div className="card">
          <div className="table-responsive">
            <table className="table table-hover mb-0">
              <thead>
                <tr><th>Name</th><th>Email</th><th>Phone</th><th>Joined</th><th>Orders</th><th>Role</th><th className="text-end">Actions</th></tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const isMe = u.id === me.id;
                  return (
                    <tr key={u.id}>
                      <td className="fw-semibold">
                        {u.name} {isMe && <span className="badge bg-warning text-dark ms-1">You</span>}
                      </td>
                      <td className="small">{u.email}</td>
                      <td className="small">{u.phone || '-'}</td>
                      <td className="small text-nowrap">{formatDate(u.created_at)}</td>
                      <td>{u.order_count}</td>
                      <td>
                        <select
                          className="form-select form-select-sm"
                          style={{ minWidth: 115 }}
                          value={u.role}
                          disabled={isMe || busyId === u.id}
                          onChange={(e) => changeRole(u, e.target.value)}
                          aria-label={`Role of ${u.name}`}
                          title={isMe ? 'You cannot change your own role' : ''}
                        >
                          <option value="customer">Customer</option>
                          <option value="admin">Admin</option>
                        </select>
                      </td>
                      <td className="text-end text-nowrap">
                        {view === 'active' ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-danger"
                            disabled={isMe}
                            onClick={() => setToArchive(u)}
                            aria-label={`Archive ${u.name}`}
                            title={isMe ? 'You cannot archive your own account' : 'Archive user'}
                          >
                            <i className="bi bi-archive" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-success"
                            disabled={busyId === u.id}
                            onClick={() => handleRestore(u)}
                            aria-label={`Restore ${u.name}`}
                          >
                            <i className="bi bi-arrow-counterclockwise me-1" />Restore
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmModal
        show={Boolean(toArchive)}
        title="Archive user"
        message={toArchive && `Archive ${toArchive.name} (${toArchive.email})? They will no longer be able to log in. Their ${toArchive.order_count} order(s) are kept, and you can restore the account any time.`}
        confirmLabel="Archive user"
        busy={archiving}
        onConfirm={handleArchive}
        onClose={() => !archiving && setToArchive(null)}
      />
    </>
  );
}
