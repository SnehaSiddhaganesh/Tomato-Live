import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { apiRequest } from '../../api/client';
import LoadingState from '../../components/LoadingState';
import ErrorState from '../../components/ErrorState';
import Card from '../../components/Card';
import { useAuth } from '../../context/AuthContext';
import useOrderTracking from '../../hooks/useOrderTracking';

const formatDate = (value) => {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Not recorded' : date.toLocaleString();
};

const formatEta = (seconds) => {
  if (!Number.isFinite(seconds) || seconds < 0) return 'Not available';
  if (seconds === 0) return '0 minutes';
  const minutes = Math.ceil(seconds / 60);
  return `${minutes} minute${minutes === 1 ? '' : 's'}`;
};

export default function OrderTrackingPage() {
  const { id } = useParams();
  const { token } = useAuth();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const tracking = useOrderTracking({ token, orderId: Number(id) });

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const response = await apiRequest(`/orders/${id}`, { token });
        if (active) setOrder(response.data);
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, [id, token]);

  if (loading) return <LoadingState label="Loading order details..." />;
  if (error) return <ErrorState message={error} onRetry={() => window.location.reload()} />;
  if (!order) return null;

  const currentStatus = tracking.latestStatus?.status || order.status;
  const statusHistory = order.statusHistory || [];
  const riderLocation = tracking.riderLocation;

  return (
    <section className="dashboard-page tracking-page">
      <div className="tracking-heading">
        <div className="dashboard-heading">
          <span className="eyebrow">Customer order</span>
          <h1>Order #{order.id}</h1>
          <p>Placed {formatDate(order.createdAt)}</p>
        </div>
        <div className={`connection-pill ${tracking.connected ? 'connected' : tracking.reconnecting ? 'reconnecting' : 'offline'}`}>
          <span />
          {tracking.connected ? 'Live connected' : tracking.reconnecting ? 'Reconnecting' : 'API fallback'}
        </div>
      </div>

      {tracking.subscriptionError ? (
        <div className="tracking-notice" role="status">{tracking.subscriptionError}</div>
      ) : null}

      <div className="tracking-grid">
        <Card title="Order status" eyebrow="Current" className="tracking-status-card">
          <div className="current-status">
            <span>{currentStatus}</span>
          </div>
          {statusHistory.length ? (
            <ol className="status-timeline">
              {statusHistory.map((entry, index) => (
                <li key={`${entry.toStatus}-${entry.createdAt}-${index}`}>
                  <span className="timeline-dot" />
                  <div>
                    <strong>{entry.toStatus}</strong>
                    <small>{formatDate(entry.createdAt)}</small>
                    {entry.reason ? <p>{entry.reason}</p> : null}
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="placeholder-text">No status history was recorded.</p>
          )}
        </Card>

        <Card title="Live tracking" eyebrow="Realtime" className="live-tracking-card">
          {tracking.eta ? (
            <div className="eta-panel">
              <span>Estimated ETA</span>
              <strong>{tracking.eta.etaSeconds === null ? 'Not available' : formatEta(tracking.eta.etaSeconds)}</strong>
              {tracking.eta.label ? <small>{tracking.eta.label}</small> : null}
            </div>
          ) : (
            <div className="tracking-status-panel">
              <strong>Waiting for live ETA</strong>
              <p>No order ETA event has been received.</p>
            </div>
          )}

          {riderLocation ? (
            <dl className="tracking-details">
              <div><dt>Rider ID</dt><dd>{riderLocation.riderId}</dd></div>
              <div><dt>Latitude</dt><dd>{riderLocation.latitude}</dd></div>
              <div><dt>Longitude</dt><dd>{riderLocation.longitude}</dd></div>
              <div><dt>Last seen</dt><dd>{formatDate(riderLocation.lastSeenAt)}</dd></div>
            </dl>
          ) : (
            <div className="tracking-status-panel">
              <strong>Rider location unavailable</strong>
              <p>No rider location event has been received.</p>
            </div>
          )}
        </Card>
      </div>

      <div className="order-details-grid">
        <Card title="Order summary" eyebrow="Details">
          <dl className="tracking-details">
            <div><dt>Order ID</dt><dd>{order.id}</dd></div>
            <div><dt>Status</dt><dd>{order.status}</dd></div>
            <div><dt>Payment status</dt><dd>{order.paymentStatus}</dd></div>
            <div><dt>Total</dt><dd>{order.currency} {order.total}</dd></div>
            <div><dt>Rider ID</dt><dd>{order.riderId ?? 'Not assigned'}</dd></div>
            <div><dt>Updated</dt><dd>{formatDate(order.updatedAt)}</dd></div>
          </dl>
          {order.deliveryAddress ? (
            <div className="delivery-address">
              <span>Delivery address</span>
              <strong>{order.deliveryAddress}</strong>
            </div>
          ) : null}
          {order.deliveryLatitude !== null && order.deliveryLongitude !== null ? (
            <div className="delivery-address">
              <span>Delivery coordinates</span>
              <strong>{order.deliveryLatitude}, {order.deliveryLongitude}</strong>
            </div>
          ) : null}
        </Card>

        <Card title="Items" eyebrow="Order">
          {order.items?.length ? (
            <div className="order-items">
              {order.items.map((item) => (
                <div className="order-item-row" key={item.menuItemId}>
                  <div>
                    <strong>{item.name}</strong>
                    <span>{item.quantity} × {item.unitPrice}</span>
                  </div>
                  <strong>{item.lineTotal}</strong>
                </div>
              ))}
            </div>
          ) : (
            <p className="placeholder-text">No order items were returned.</p>
          )}
        </Card>
      </div>
    </section>
  );
}
