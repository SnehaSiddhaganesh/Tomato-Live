import { useState } from 'react';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import Card from '../../components/Card';

const formatValue = (value) => {
  if (value === null || value === undefined || value === '') return 'Not recorded';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};

export default function AdminDashboardPage() {
  const { token } = useAuth();
  const [orderId, setOrderId] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setResult(null);
    const parsed = Number(orderId);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
      setError('Enter a positive whole-number order ID.');
      return;
    }
    setLoading(true);
    try {
      const response = await apiRequest(
        `/operations/orders/${parsed}/delay-classification`,
        { token }
      );
      setResult(response.data);
    } catch (err) {
      setError(err.status === 403
        ? 'This action is restricted to active ADMIN accounts.'
        : err.status === 401
          ? 'Authentication expired. Log in again.'
          : err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="dashboard-page admin-page">
      <div className="dashboard-heading">
        <span className="eyebrow">Admin operations</span>
        <h1>Operational delay classification</h1>
        <p>Uses only backend order evidence and status history.</p>
      </div>

      <Card title="Look up an order" eyebrow="Delay analysis">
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
            {loading ? 'Analyzing...' : 'Classify delay'}
          </button>
        </form>
      </Card>

      {error ? <div className="form-error admin-result-error" role="alert">{error}</div> : null}

      {result ? (
        <Card title="Classification" eyebrow={result.confidence || 'unknown'} className="classification-card">
          <dl className="tracking-details classification-details">
            <div><dt>Category</dt><dd>{formatValue(result.category)}</dd></div>
            <div><dt>Confidence</dt><dd>{formatValue(result.confidence)}</dd></div>
          </dl>
          <div className="classification-explanation">
            <span>Explanation</span>
            <p>{formatValue(result.explanation)}</p>
          </div>
          <div className="classification-evidence">
            <span>Supporting evidence</span>
            {result.evidence && typeof result.evidence === 'object'
              ? (
                <dl className="tracking-details">
                  {Object.entries(result.evidence).map(([key, value]) => (
                    <div key={key}><dt>{key}</dt><dd>{formatValue(value)}</dd></div>
                  ))}
                </dl>
              )
              : <p>Not recorded</p>}
          </div>
        </Card>
      ) : null}
    </section>
  );
}
