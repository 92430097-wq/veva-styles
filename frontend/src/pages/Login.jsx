/** Login page with client-side validation and server error messages. */
import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Login() {
  const { login, isAuthenticated } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from || '/';

  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  if (isAuthenticated && !submitting) return <Navigate to={redirectTo} replace />;

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    setErrors({ ...errors, [e.target.name]: '' });
  };

  const validate = () => {
    const next = {};
    if (!EMAIL_REGEX.test(form.email.trim())) next.email = 'Please enter a valid email address.';
    if (!form.password) next.password = 'Please enter your password.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setServerError('');
    if (!validate()) return;

    setSubmitting(true);
    try {
      const user = await login(form.email.trim(), form.password);
      toast.success(`Welcome back, ${user.name.split(' ')[0]}!`);
      navigate(user.role === 'admin' && redirectTo === '/' ? '/admin' : redirectTo, { replace: true });
    } catch (err) {
      setServerError(err.message);
      setSubmitting(false);
    }
  };

  return (
    <div className="container py-5 page-fade">
      <div className="card auth-card">
        <div className="card-header">
          <h1>Welcome back</h1>
          <small className="text-light opacity-75">Log in to your Veva Styles account</small>
        </div>
        <div className="card-body p-4">
          {serverError && (
            <div className="alert alert-danger py-2"><i className="bi bi-exclamation-triangle me-2" />{serverError}</div>
          )}
          <form onSubmit={handleSubmit} noValidate>
            <div className="mb-3">
              <label className="form-label" htmlFor="email">Email</label>
              <div className="input-group has-validation">
                <span className="input-group-text"><i className="bi bi-envelope" /></span>
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  className={`form-control ${errors.email ? 'is-invalid' : ''}`}
                  value={form.email}
                  onChange={handleChange}
                />
                <div className="invalid-feedback">{errors.email}</div>
              </div>
            </div>
            <div className="mb-4">
              <div className="d-flex justify-content-between align-items-baseline">
                <label className="form-label" htmlFor="password">Password</label>
                <Link to="/forgot-password" className="small">Forgot your password?</Link>
              </div>
              <div className="input-group has-validation">
                <span className="input-group-text"><i className="bi bi-lock" /></span>
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  className={`form-control ${errors.password ? 'is-invalid' : ''}`}
                  value={form.password}
                  onChange={handleChange}
                />
                <button type="button" className="btn btn-outline-dark" onClick={() => setShowPassword((s) => !s)} aria-label="Show or hide password">
                  <i className={`bi ${showPassword ? 'bi-eye-slash' : 'bi-eye'}`} />
                </button>
                <div className="invalid-feedback">{errors.password}</div>
              </div>
            </div>
            <button type="submit" className="btn btn-primary w-100" disabled={submitting}>
              {submitting && <span className="spinner-border spinner-border-sm me-2" />}
              Log in
            </button>
          </form>
          <p className="text-center small mt-4 mb-0">
            New to Veva Styles? <Link to="/signup" state={location.state}>Create an account</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
