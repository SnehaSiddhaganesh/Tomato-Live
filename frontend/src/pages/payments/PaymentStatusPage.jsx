import { useState } from 'react';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import Card from '../../components/Card';

const formatDate = (value) => {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Not recorded' : date.toLocaleString();
};

export default function PaymentStatusPage({ compact = false }) {
  const { token } = useAuth();
  const [orderId, setOrderId] = useState('');
  const [payment, setPayment] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setPayment(null);
    const parsed = Number(orderId);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
      setError('Enter a positive whole-number order ID.');
      return;
    }
    setLoading(true);
    try {
      const response = await apiRequest(`/payments/order/${parsed}`, { token });
      setPayment(response.data);
    } catch (err) {
      setError(err.status === 403
        ? 'You do not have permission to view this payment.'
        : err.status === 401
          ? 'Authentication expired. Log in again.'
          : err.status === 404
            ? 'Payment not found.'
            : err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className={compact ? 'payment-status compact-payment-status' : 'dashboard-page'}>
      {!compact ? (
        <div className="dashboard-heading">
          <span className="eyebrow">Payment status</span>
          <h1>Look up a payment</h1>
        </div>
      ) : null}

      <Card title="Payment lookup" eyebrow="Backend status">
        <form className="admin-search" onSubmit={submit}>
          <label>Order ID
            <input
              type="number"
              min="1"
              step="1"
              value={orderId}
              onChange={(event) => setOrderId(event.target.value)}
              required
            />
          </label>
          <button className="button button-primary" type="submit" disabled={loading}>
            {loading ? 'Loading...' : 'Check payment'}
          </button>
        </form>
      </Card>

      {error ? <div className="form-error admin-result-error" role="alert">{error}</div> : null}

      {payment ? (
        <Card title="Payment details" eyebrow={payment.status || 'Recorded'} className="payment-details-card">
          <dl className="tracking-details payment-details-grid">
            <div><dt>ID</dt><dd>{payment.id}</dd></div>
            <div><dt>Order ID</dt><dd>{payment.orderId}</dd></div>
            <div><dt>Amount</dt><dd>{payment.amount}</dd></div>
            <div><dt>Currency</dt><dd>{payment.currency}</dd></div>
            <div><dt>Status</dt><dd>{payment.status}</dd></div>
            <div><dt>Order status</dt><dd>{payment.orderStatus}</dd></div>
            <div><dt>Order payment status</dt><dd>{payment.orderPaymentStatus}</dd></div>
            <div><dt>Provider reference</dt><dd>{payment.providerReference}</dd></div>
            <div><dt>Created</dt><dd>{formatDate(payment.createdAt)}</dd></div>
            <div><dt>Updated</dt><dd>{formatDate(payment.updatedAt)}</dd></div>
            <div><dt>Completed</dt><dd>{formatDate(payment.completedAt)}</dd></div>
          </dl>
        </Card>
      ) : null}
    </section>
  );
}
