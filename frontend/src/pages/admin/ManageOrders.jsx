/** Admin: all orders, filter by status, view items, change the status, archive / restore. */
import { Fragment, useCallback, useEffect, useState } from 'react';
import { ordersApi } from '../../api/api';
import { useToast } from '../../context/ToastContext';
import Loader from '../../components/Loader';
import EmptyState from '../../components/EmptyState';
import StatusBadge from '../../components/StatusBadge';
import ArchiveToggle from '../../components/ArchiveToggle';
import { formatDateTime, formatPrice } from '../../utils/format';

const STATUSES = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];

export default function ManageOrders() {
  const toast = useToast();
  const [orders, setOrders] = useState([]);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(null); // id of the order showing its items
  const [updatingId, setUpdatingId] = useState(null);
  const [view, setView] = useState('active'); // 'active' | 'archived'

  const load = useCallback(() => {
    setLoading(true);
    ordersApi
      .all({ status: filter, archived: view })
      .then((d) => { setOrders(d.orders); setError(''); })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [filter, view]);

  const toggleArchive = async (order) => {
    const archiving = view === 'active';
    if (archiving && !window.confirm(`Archive order #${order.id}? It will be hidden from this list (nothing is deleted). You can restore it from Archived.`)) return;
    setUpdatingId(order.id);
    try {
      if (archiving) await ordersApi.archive(order.id);
      else await ordersApi.restore(order.id);
      setOrders((list) => list.filter((o) => o.id !== order.id));
      toast.success(`Order #${order.id} ${archiving ? 'archived' : 'restored'}.`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setUpdatingId(null);
    }
  };

  useEffect(load, [load]);

  const changeStatus = async (order, status) => {
    if (status === order.status) return;
    if (status === 'cancelled' && !window.confirm(`Cancel order #${order.id}? Items will be returned to stock.`)) return;

    setUpdatingId(order.id);
    try {
      const { order: updated } = await ordersApi.updateStatus(order.id, status);
      // Keep the customer name/email from the list (the update response doesn't include them).
      setOrders((list) => list.map((o) => (o.id === updated.id ? { ...o, ...updated } : o)));
      toast.success(`Order #${order.id} is now ${status}.`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <>
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <h1 className="h3 section-title mb-0">Orders</h1>
        <div className="d-flex flex-wrap gap-2">
          <ArchiveToggle value={view} onChange={setView} />
          <select className="form-select w-auto" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter by status">
            <option value="">All statuses</option>
            {STATUSES.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
          </select>
        </div>
      </div>

      {error && <div className="alert alert-danger">{error}</div>}
      {loading ? (
        <Loader label="Loading orders..." />
      ) : orders.length === 0 ? (
        <EmptyState icon="bi-receipt" title="No orders" message={filter ? `There are no ${filter} orders.` : 'Orders will appear here.'} />
      ) : (
        <div className="card">
          <div className="table-responsive">
            <table className="table table-hover mb-0">
              <thead>
                <tr><th>#</th><th>Customer</th><th>Date</th><th>Total</th><th>Status</th><th>Change status</th><th /></tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <Fragment key={o.id}>
                    <tr>
                      <td className="fw-semibold">{o.id}</td>
                      <td>
                        <div>{o.customer_name}</div>
                        <div className="small text-muted">{o.customer_email}</div>
                      </td>
                      <td className="small text-nowrap">{formatDateTime(o.created_at)}</td>
                      <td>{formatPrice(o.total)}</td>
                      <td><StatusBadge status={o.status} /></td>
                      <td>
                        <div className="d-flex align-items-center gap-2">
                          <select
                            className="form-select form-select-sm"
                            style={{ minWidth: 130 }}
                            value={o.status}
                            disabled={o.status === 'cancelled' || updatingId === o.id}
                            onChange={(e) => changeStatus(o, e.target.value)}
                            aria-label={`Status of order ${o.id}`}
                          >
                            {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                          </select>
                          {updatingId === o.id && <span className="spinner-border spinner-border-sm" />}
                        </div>
                      </td>
                      <td className="text-nowrap">
                        <button
                          type="button"
                          className="btn btn-sm btn-link"
                          onClick={() => setExpanded(expanded === o.id ? null : o.id)}
                          aria-expanded={expanded === o.id}
                        >
                          {expanded === o.id ? 'Hide' : 'Details'}
                        </button>
                        <button
                          type="button"
                          className={`btn btn-sm ${view === 'active' ? 'btn-outline-secondary' : 'btn-outline-success'}`}
                          onClick={() => toggleArchive(o)}
                          disabled={updatingId === o.id}
                          aria-label={`${view === 'active' ? 'Archive' : 'Restore'} order ${o.id}`}
                          title={view === 'active' ? 'Archive' : 'Restore'}
                        >
                          <i className={`bi ${view === 'active' ? 'bi-archive' : 'bi-arrow-counterclockwise'}`} />
                        </button>
                      </td>
                    </tr>
                    {expanded === o.id && (
                      <tr>
                        <td colSpan="7" className="bg-beige">
                          <div className="row small g-3 p-2">
                            <div className="col-md-5">
                              <div><strong>Ship to:</strong> {o.shipping_address}</div>
                              <div><strong>Phone:</strong> {o.phone}</div>
                            </div>
                            <div className="col-md-7">
                              {o.items.map((item) => (
                                <div key={item.id} className="d-flex justify-content-between">
                                  <span>{item.name}{item.size && ` (${item.size})`} × {item.quantity}</span>
                                  <span>{formatPrice(item.unit_price * item.quantity)}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
