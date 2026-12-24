/** Signup page with client-side validation and server error messages (e.g. email taken). */
import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^\+?[0-9\s-]{7,20}$/;

export default function Signup() {
  const { signup, isAuthenticated } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from || '/';

  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', confirmPassword: '' });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (isAuthenticated && !submitting) return <Navigate to={redirectTo} replace />;

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    setErrors({ ...errors, [e.target.name]: '' });
  };

  const validate = () => {
    const next = {};
    if (form.name.trim().length < 2) next.name = 'Name must be at least 2 characters.';
    if (!EMAIL_REGEX.test(form.email.trim())) next.email = 'Please enter a valid email address.';
    if (form.phone.trim() && !PHONE_REGEX.test(form.phone.trim())) next.phone = 'Please enter a valid phone number.';
    if (form.password.length < 6) next.password = 'Password must be at least 6 characters.';
    if (form.confirmPassword !== form.password) next.confirmPassword = 'Passwords do not match.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setServerError('');
    if (!validate()) return;

    setSubmitting(true);
    try {
      const user = await signup({
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim() || undefined,
        password: form.password,
      });
      toast.success(`Welcome to Veva Styles, ${user.name.split(' ')[0]}!`);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      // Show field errors from express-validator next to the right input.
      if (err.details) {
        const fieldErrors = {};
        err.details.forEach((d) => { fieldErrors[d.field] = d.message; });
        setErrors(fieldErrors);
      }
      setServerError(err.message);
      setSubmitting(false);
    }
  };

  /** Small helper to render one labelled input. */
  const field = (name, label, type = 'text', icon = 'bi-person', extra = {}) => (
    <div className="mb-3">
      <label className="form-label" htmlFor={name}>{label}</label>
      <div className="input-group has-validation">
        <span className="input-group-text"><i className={`bi ${icon}`} /></span>
        <input
          id={name}
          name={name}
          type={type}
          className={`form-control ${errors[name] ? 'is-invalid' : ''}`}
          value={form[name]}
          onChange={handleChange}
          {...extra}
        />
        <div className="invalid-feedback">{errors[name]}</div>
      </div>
    </div>
  );

  return (
    <div className="container py-5 page-fade">
      <div className="card auth-card">
        <div className="card-header">
          <h1>Create account</h1>
          <small className="text-light opacity-75">Join Veva Styles in a few seconds</small>
        </div>
        <div className="card-body p-4">
          {serverError && (
            <div className="alert alert-danger py-2"><i className="bi bi-exclamation-triangle me-2" />{serverError}</div>
          )}
          <form onSubmit={handleSubmit} noValidate>
            {field('name', 'Full name', 'text', 'bi-person', { autoComplete: 'name' })}
            {field('email', 'Email', 'email', 'bi-envelope', { autoComplete: 'email' })}
            {field('phone', 'Phone (optional)', 'tel', 'bi-telephone', { autoComplete: 'tel', placeholder: '+961 70 123 456' })}
            {field('password', 'Password', 'password', 'bi-lock', { autoComplete: 'new-password' })}
            {field('confirmPassword', 'Confirm password', 'password', 'bi-lock-fill', { autoComplete: 'new-password' })}
            <button type="submit" className="btn btn-primary w-100 mt-2" disabled={submitting}>
              {submitting && <span className="spinner-border spinner-border-sm me-2" />}
              Sign up
            </button>
            <p className="small text-muted text-center mt-2 mb-0">
              By signing up you accept our <Link to="/terms">terms of sale</Link> and{' '}
              <Link to="/privacy">privacy policy</Link>.
            </p>
          </form>
          <p className="text-center small mt-4 mb-0">
            Already have an account? <Link to="/login" state={location.state}>Log in</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
