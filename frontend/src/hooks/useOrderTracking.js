import { useEffect, useRef, useState } from 'react';
import { createSocket } from '../services/socket';

export default function useOrderTracking({ token, orderId }) {
  const socketRef = useRef(null);
  const [events, setEvents] = useState([]);
  const [connected, setConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [subscriptionError, setSubscriptionError] = useState('');
  const [latestStatus, setLatestStatus] = useState(null);
  const [riderLocation, setRiderLocation] = useState(null);
  const [eta, setEta] = useState(null);

  useEffect(() => {
    if (!token || !orderId) return undefined;
    const socket = createSocket(token);
    socketRef.current = socket;
    setSubscriptionError('');
    socket.on('connect', () => {
      setConnected(true);
      setReconnecting(false);
      socket.emit('order.subscribe', { orderId }, (ack) => {
        if (!ack?.success) {
          const message = ack?.message || 'Unable to subscribe to live order updates.';
          setSubscriptionError(message);
          setEvents((current) => [...current, { type: 'subscribe-error', payload: ack }]);
        } else {
          setSubscriptionError('');
        }
      });
    });
    socket.on('disconnect', (reason) => {
      setConnected(false);
      setReconnecting(reason !== 'io client disconnect');
    });
    socket.on('reconnect_attempt', () => setReconnecting(true));
    socket.io.on('reconnect_failed', () => {
      setReconnecting(false);
      setSubscriptionError('Live tracking could not reconnect. Order details remain available from the API.');
    });
    socket.on('connect_error', (error) => {
      setConnected(false);
      setReconnecting(false);
      setSubscriptionError(error?.message || 'Live tracking is unavailable.');
    });
    socket.on('order.status', (payload) => {
      setLatestStatus(payload);
      setEvents((current) => [...current, { type: 'order.status', payload }]);
    });
    socket.on('rider.location', (payload) => {
      setRiderLocation(payload);
      setEvents((current) => [...current, { type: 'rider.location', payload }]);
    });
    socket.on('order.eta', (payload) => {
      setEta(payload);
      setEvents((current) => [...current, { type: 'order.eta', payload }]);
    });

    return () => {
      if (socket.connected) socket.emit('order.unsubscribe', { orderId });
      socket.off();
      socket.io.off();
      socket.disconnect();
    };
  }, [token, orderId]);

  return {
    connected,
    reconnecting,
    subscriptionError,
    latestStatus,
    riderLocation,
    eta,
    events,
  };
}
