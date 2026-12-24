/** "Forgot your password?": asks for the email and sends a reset link. */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { authApi } from '../api/api';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [serverError, setServerError] = useState('');
  const [sentMessage, setSentMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setServerError('');
    if (!EMAIL_REGEX.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    setSubmitting(true);
    try {
      const { message } = await authApi.forgotPassword(email.trim());
      setSentMessage(message);
    } catch (err) {
      setServerError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="container py-5 page-fade">
      <div className="card auth-card">
        <div className="card-header">
          <h1>Forgot your password?</h1>
          <small className="text-light opacity-75">We will email you a link to choose a new one</small>
        </div>
        <div className="card-body p-4">
          {sentMessage ? (
            <>
              <div className="alert alert-success" role="status">
                <i className="bi bi-envelope-check me-2" />{sentMessage}
              </div>
              <p className="text-center small mb-0"><Link to="/login">Back to log in</Link></p>
            </>
          ) : (
            <>
              {serverError && (
                <div className="alert alert-danger py-2"><i className="bi bi-exclamation-triangle me-2" />{serverError}</div>
              )}
              <form onSubmit={handleSubmit} noValidate>
                <div className="mb-4">
                  <label className="form-label" htmlFor="email">Email</label>
                  <div className="input-group has-validation">
                    <span className="input-group-text"><i className="bi bi-envelope" /></span>
                    <input
                      id="email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      className={`form-control ${error ? 'is-invalid' : ''}`}
                      value={email}
                      onChange={(e) => { setEmail(e.target.value); setError(''); }}
                    />
                    <div className="invalid-feedback">{error}</div>
                  </div>
                </div>
                <button type="submit" className="btn btn-primary w-100" disabled={submitting}>
                  {submitting && <span className="spinner-border spinner-border-sm me-2" />}
                  Send the link
                </button>
              </form>
              <p className="text-center small mt-4 mb-0">
                Remembered it? <Link to="/login">Log in</Link>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
