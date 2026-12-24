/**
 * Checkout: shipping address + phone, then create the order.
 * Only product ids, sizes and quantities are sent; the server checks stock
 * and computes the real total from database prices.
 */
import { useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ordersApi } from '../api/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import ProductImage from '../components/ProductImage';
import { formatPrice } from '../utils/format';

const PHONE_REGEX = /^\+?[0-9\s-]{7,20}$/;
const CHECKOUT_KEY = 'veva_checkout_id';

/** Random UUID v4 (crypto.randomUUID needs HTTPS; getRandomValues works everywhere). */
const newUuid = () => {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

/**
 * One id per checkout attempt, kept in sessionStorage. Pressing "Place order"
 * twice, retrying after a timeout, or reloading the page sends the same id, so
 * the server returns the existing order instead of creating a second one.
 * A different cart gets a new id.
 */
const checkoutIdFor = (cartItems) => {
  const cartHash = JSON.stringify(cartItems.map((i) => [i.productId, i.size || '', i.quantity]));
  try {
    const saved = JSON.parse(sessionStorage.getItem(CHECKOUT_KEY) || 'null');
    if (saved && saved.cartHash === cartHash) return saved.id;
  } catch {
    // ignore unreadable storage
  }
  const id = newUuid();
  try {
    sessionStorage.setItem(CHECKOUT_KEY, JSON.stringify({ id, cartHash }));
  } catch {
    // storage unavailable (private mode): the id still protects this page's retries
  }
  return id;
};

export default function Checkout() {
  const { user } = useAuth();
  const { items, subtotal, clearCart } = useCart();
  const toast = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState({ shipping_address: '', phone: user?.phone || '' });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false); // blocks a second click before React re-renders

  // Nothing to check out (also covers the moment right after a successful order)
  if (items.length === 0 && !submitting) return <Navigate to="/cart" replace />;

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    setErrors({ ...errors, [e.target.name]: '' });
  };

  const validate = () => {
    const next = {};
    if (form.shipping_address.trim().length < 5) next.shipping_address = 'Please enter your full shipping address.';
    if (!PHONE_REGEX.test(form.phone.trim())) next.phone = 'Please enter a valid phone number (e.g. +961 70 123 456).';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setServerError('');
    if (inFlight.current || !validate()) return;

    inFlight.current = true;
    setSubmitting(true);
    try {
      const { order } = await ordersApi.create({
        shipping_address: form.shipping_address.trim(),
        phone: form.phone.trim(),
        items: items.map((i) => ({ product_id: i.productId, quantity: i.quantity, size: i.size || undefined })),
        client_request_id: checkoutIdFor(items),
      });
      try {
        sessionStorage.removeItem(CHECKOUT_KEY);
      } catch {
        // ignore
      }
      // The cart is cleared only after the server confirmed the order.
      clearCart();
      toast.success(`Order #${order.id} placed successfully! Thank you for shopping with us.`);
      navigate('/dashboard?tab=orders', { replace: true });
    } catch (err) {
      // The cart is kept; pressing the button again reuses the same checkout id.
      setServerError(err.message);
      setSubmitting(false);
      inFlight.current = false;
    }
  };

  return (
    <div className="container py-5 page-fade">
      <h1 className="section-title">Checkout</h1>
      <div className="row g-4">
        <div className="col-lg-7">
          <div className="card">
            <div className="card-body p-4">
              <h2 className="h5 mb-3"><i className="bi bi-geo-alt me-2" />Shipping details</h2>
              {serverError && (
                <div className="alert alert-danger">
                  <i className="bi bi-exclamation-triangle me-2" />{serverError}
                  <div className="small mt-1">You can adjust your <Link to="/cart">cart</Link> and try again.</div>
                </div>
              )}
              <form onSubmit={handleSubmit} noValidate>
                <div className="mb-3">
                  <label className="form-label">Full name</label>
                  <input className="form-control" value={user?.name || ''} disabled />
                </div>
                <div className="mb-3">
                  <label className="form-label" htmlFor="shipping_address">Shipping address</label>
                  <textarea
                    id="shipping_address"
                    name="shipping_address"
                    rows="3"
                    className={`form-control ${errors.shipping_address ? 'is-invalid' : ''}`}
                    placeholder="Street, building, floor, city"
                    value={form.shipping_address}
                    onChange={handleChange}
                  />
                  <div className="invalid-feedback">{errors.shipping_address}</div>
                </div>
                <div className="mb-4">
                  <label className="form-label" htmlFor="phone">Phone number</label>
                  <input
                    id="phone"
                    name="phone"
                    type="tel"
                    className={`form-control ${errors.phone ? 'is-invalid' : ''}`}
                    placeholder="+961 70 123 456"
                    value={form.phone}
                    onChange={handleChange}
                  />
                  <div className="invalid-feedback">{errors.phone}</div>
                  <div className="form-text">We will send order updates to this number.</div>
                </div>
                <div className="alert alert-info small">
                  <i className="bi bi-cash-coin me-2" />Payment: cash on delivery.
                </div>
                <button type="submit" className="btn btn-primary btn-lg w-100" disabled={submitting}>
                  {submitting ? (
                    <><span className="spinner-border spinner-border-sm me-2" />Placing order...</>
                  ) : (
                    <>Place order &middot; {formatPrice(subtotal)}</>
                  )}
                </button>
              </form>
            </div>
          </div>
        </div>

        <div className="col-lg-5">
          <div className="card card-beige">
            <div className="card-body">
              <h2 className="h5 mb-3">Your order</h2>
              {items.map((item) => (
                <div key={item.key} className="d-flex gap-3 align-items-center mb-3">
                  <div className="table-thumb"><ProductImage src={item.image_url} alt={item.name} small /></div>
                  <div className="flex-grow-1 small">
                    <div className="fw-semibold">{item.name}</div>
                    <div className="text-muted">{item.size && `Size ${item.size} · `}Qty {item.quantity}</div>
                  </div>
                  <div className="small fw-semibold">{formatPrice(item.price * item.quantity)}</div>
                </div>
              ))}
              <hr />
              <div className="d-flex justify-content-between fw-bold fs-5">
                <span>Total</span><span>{formatPrice(subtotal)}</span>
              </div>
              <p className="small text-muted mb-0 mt-2">The final total is confirmed by our server using current prices.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
