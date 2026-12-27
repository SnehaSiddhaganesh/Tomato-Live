import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

export default function RegisterPage() {
  const { user, register, loading, error } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    role: 'CUSTOMER',
  });

  if (user) return <Navigate to="/" replace />;
  const change = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  const submit = async (event) => {
    event.preventDefault();
    try {
      await register(form);
      navigate('/', { replace: true });
    } catch {
      // Context exposes the API error.
    }
  };

  return (
    <section className="auth-page">
      <div className="auth-intro">
        <span className="eyebrow">Join Tomato Live</span>
        <h1>One account. Every role in the delivery journey.</h1>
      </div>
      <form className="auth-card" onSubmit={submit}>
        <h2>Create account</h2>
        {error ? <div className="form-error" role="alert">{error}</div> : null}
        <label>Full name
          <input name="name" value={form.name} onChange={change} required maxLength={100} />
        </label>
        <label>Email
          <input name="email" type="email" value={form.email} onChange={change} required />
        </label>
        <label>Phone
          <input name="phone" value={form.phone} onChange={change} required placeholder="+919800000001" />
        </label>
        <label>Password
          <input name="password" type="password" value={form.password} onChange={change} required />
        </label>
        <label>Account role
          <select name="role" value={form.role} onChange={change}>
            <option value="CUSTOMER">Customer</option>
            <option value="RESTAURANT">Restaurant</option>
            <option value="RIDER">Rider</option>
          </select>
        </label>
        <button className="button button-primary button-full" disabled={loading} type="submit">
          {loading ? 'Creating account...' : 'Create account'}
        </button>
        <p className="auth-switch">Already registered? <Link to="/login">Log in</Link></p>
      </form>
    </section>
  );
}
