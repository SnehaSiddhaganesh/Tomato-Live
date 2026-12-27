import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

export default function LoginPage() {
  const { user, login, loading, error } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', phone: '', password: '' });
  const [localError, setLocalError] = useState('');

  if (user) return <Navigate to="/" replace />;

  const change = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setLocalError('');
    const hasEmail = Boolean(form.email);
    const hasPhone = Boolean(form.phone);
    if (hasEmail === hasPhone) {
      setLocalError('Provide exactly one of email or phone.');
      return;
    }
    try {
      await login({
        password: form.password,
        ...(hasEmail ? { email: form.email } : { phone: form.phone }),
      });
      navigate(location.state?.from?.pathname || '/', { replace: true });
    } catch {
      // Context exposes the API error.
    }
  };

  return (
    <section className="auth-page">
      <div className="auth-intro">
        <span className="eyebrow">Welcome back</span>
        <h1>Sign in to keep dinner moving.</h1>
        <p>Use either your email or phone number. Never share account credentials.</p>
      </div>
      <form className="auth-card" onSubmit={submit}>
        <h2>Log in</h2>
        {(error || localError) ? <div className="form-error" role="alert">{localError || error}</div> : null}
        <label>Email
          <input name="email" type="email" value={form.email} onChange={change} placeholder="you@example.com" />
        </label>
        <div className="form-divider"><span>or</span></div>
        <label>Phone
          <input name="phone" value={form.phone} onChange={change} placeholder="+919800000001" />
        </label>
        <label>Password
          <input name="password" type="password" value={form.password} onChange={change} required maxLength={200} />
        </label>
        <button className="button button-primary button-full" disabled={loading} type="submit">
          {loading ? 'Signing in...' : 'Log in'}
        </button>
        <p className="auth-switch">New to Tomato Live? <Link to="/register">Create an account</Link></p>
      </form>
    </section>
  );
}
