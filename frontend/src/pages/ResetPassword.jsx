/**
 * Choose a new password from the emailed link: /reset-password#token=...
 * The token is in the #fragment, so it never reaches any server log. It is
 * read once and then removed from the address bar.
 */
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authApi } from '../api/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const readToken = () => new URLSearchParams(window.location.hash.slice(1)).get('token') || '';

export default function ResetPassword() {
  const navigate = useNavigate();
  const toast = useToast();
  const { logout } = useAuth();
  const [token] = useState(readToken);
  const [form, setForm] = useState({ password: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, []);

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    setErrors({ ...errors, [e.target.name]: '' });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setServerError('');
    const next = {};
    if (form.password.length < 6) next.password = 'Password must be at least 6 characters long.';
    if (form.confirm !== form.password) next.confirm = 'The two passwords are not the same.';
    setErrors(next);
    if (Object.keys(next).length) return;

    setSubmitting(true);
    try {
      const { message } = await authApi.resetPassword(token, form.password);
      logout(); // any session in this browser is from before the reset
      toast.success(message);
      navigate('/login', { replace: true });
    } catch (err) {
      setServerError(err.message);
      setSubmitting(false);
    }
  };

  const field = (name, label, autoComplete) => (
    <div className="mb-3">
      <label className="form-label" htmlFor={name}>{label}</label>
      <div className="input-group has-validation">
        <span className="input-group-text"><i className="bi bi-lock" /></span>
        <input
          id={name}
          name={name}
          type={showPassword ? 'text' : 'password'}
          autoComplete={autoComplete}
          className={`form-control ${errors[name] ? 'is-invalid' : ''}`}
          value={form[name]}
          onChange={handleChange}
        />
        {name === 'password' && (
          <button type="button" className="btn btn-outline-dark" onClick={() => setShowPassword((s) => !s)} aria-label="Show or hide password">
            <i className={`bi ${showPassword ? 'bi-eye-slash' : 'bi-eye'}`} />
          </button>
        )}
        <div className="invalid-feedback">{errors[name]}</div>
      </div>
    </div>
  );

  return (
    <div className="container py-5 page-fade">
      <div className="card auth-card">
        <div className="card-header">
          <h1>Choose a new password</h1>
          <small className="text-light opacity-75">For your Veva Styles account</small>
        </div>
        <div className="card-body p-4">
          {!token ? (
            <>
              <div className="alert alert-warning">
                <i className="bi bi-exclamation-triangle me-2" />
                This link is incomplete. Please open the link from the email again, or ask for a new one.
              </div>
              <Link to="/forgot-password" className="btn btn-primary w-100">Ask for a new link</Link>
            </>
          ) : (
            <>
              {serverError && (
                <div className="alert alert-danger py-2">
                  <i className="bi bi-exclamation-triangle me-2" />{serverError}{' '}
                  <Link to="/forgot-password">Ask for a new link</Link>
                </div>
              )}
              <form onSubmit={handleSubmit} noValidate>
                {field('password', 'New password', 'new-password')}
                {field('confirm', 'Repeat the new password', 'new-password')}
                <button type="submit" className="btn btn-primary w-100 mt-2" disabled={submitting}>
                  {submitting && <span className="spinner-border spinner-border-sm me-2" />}
                  Save the new password
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
