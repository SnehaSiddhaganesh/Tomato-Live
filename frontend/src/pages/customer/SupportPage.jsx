import { useState } from 'react';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../context/AuthContext';

export default function SupportPage() {
  const { token } = useAuth();
  const [question, setQuestion] = useState('');
  const [orderId, setOrderId] = useState('');
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);

  const sendQuestion = async (event) => {
    event.preventDefault();
    const trimmed = question.trim();
    if (!trimmed) return;

    let parsedOrderId;
    if (orderId.trim()) {
      parsedOrderId = Number(orderId);
      if (!Number.isSafeInteger(parsedOrderId) || parsedOrderId <= 0) {
        setMessages((current) => [
          ...current,
          { role: 'error', text: 'Order ID must be a positive whole number.' },
        ]);
        return;
      }
    }

    setMessages((current) => [...current, { role: 'user', text: trimmed }]);
    setQuestion('');
    setLoading(true);
    try {
      const body = {
        question: trimmed,
        ...(parsedOrderId ? { orderId: parsedOrderId } : {}),
      };
      const response = await apiRequest('/support/ask', {
        method: 'POST',
        token,
        body,
      });
      setMessages((current) => [
        ...current,
        {
          role: 'assistant',
          answer: response.data.answer,
          orderId: response.data.orderId,
          provider: response.data.provider,
          toolCalls: Array.isArray(response.data.toolCalls) ? response.data.toolCalls : [],
        },
      ]);
    } catch (err) {
      setMessages((current) => [
        ...current,
        {
          role: 'error',
          text: err.status === 401
            ? 'Authentication expired. Log in again.'
            : err.details?.length
              ? err.details.map((detail) => detail.message).join(' ')
              : err.message,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="dashboard-page support-page">
      <div className="dashboard-heading">
        <span className="eyebrow">Customer support</span>
        <h1>Tomato Live assistant</h1>
        <p>Answers are returned by the backend support provider.</p>
      </div>

      <div className="support-shell">
        <div className="support-thread" role="log" aria-live="polite">
          {messages.length === 0 ? (
            <div className="support-empty">
              <strong>Ask about an order</strong>
              <p>Provide a question and optionally the order ID.</p>
            </div>
          ) : null}
          {messages.map((message, index) => (
            <article
              className={`support-message ${message.role}`}
              key={`${message.role}-${index}`}
            >
              {message.role === 'user' ? <p>{message.text}</p> : null}
              {message.role === 'error' ? <p>{message.text}</p> : null}
              {message.role === 'assistant' ? (
                <>
                  <p>{message.answer}</p>
                  <dl className="support-meta">
                    {message.orderId !== null && message.orderId !== undefined ? (
                      <div><dt>Order ID</dt><dd>{message.orderId}</dd></div>
                    ) : null}
                    {message.provider ? (
                      <div><dt>Provider</dt><dd>{message.provider}</dd></div>
                    ) : null}
                    {message.toolCalls.length ? (
                      <div><dt>Tool calls</dt><dd>{message.toolCalls.join(', ')}</dd></div>
                    ) : null}
                  </dl>
                </>
              ) : null}
            </article>
          ))}
          {loading ? (
            <article className="support-message assistant loading-message" role="status">
              <span className="spinner" /> Waiting for the support answer...
            </article>
          ) : null}
        </div>

        <form className="support-composer" onSubmit={sendQuestion}>
          <label>Order ID (optional)
            <input
              type="number"
              min="1"
              step="1"
              value={orderId}
              onChange={(event) => setOrderId(event.target.value)}
              placeholder="Leave blank to use the latest owned order"
            />
          </label>
          <div className="support-input-row">
            <input
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              maxLength={1000}
              required
              placeholder="Ask about your order..."
            />
            <button className="button button-primary" type="submit" disabled={loading || !question.trim()}>
              Send
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
