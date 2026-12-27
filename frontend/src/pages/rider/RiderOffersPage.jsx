import { useEffect, useState } from 'react';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import LoadingState from '../../components/LoadingState';
import ErrorState from '../../components/ErrorState';
import Card from '../../components/Card';

export default function RiderOffersPage() {
  const { token, user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [offers, setOffers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actingId, setActingId] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadOffers = async (riderId) => {
    if (!riderId) return;
    setError('');
    try {
      const response = await apiRequest(`/riders/${riderId}/offers`, { token });
      setOffers(Array.isArray(response.offers) ? response.offers : []);
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const riderResponse = await apiRequest('/riders/me', { token });
        if (!active) return;
        setProfile(riderResponse.data);
        await loadOffers(riderResponse.data.riderId);
      } catch (err) {
        if (active) {
          if (err.status === 404) setProfile(null);
          else setError(err.message);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (!profile?.riderId) return undefined;
    const interval = window.setInterval(() => loadOffers(profile.riderId), 15000);
    return () => window.clearInterval(interval);
  }, [profile?.riderId, token]);

  const acceptOffer = async (offer) => {
    setActingId(offer.offer_id);
    setError('');
    setSuccess('');
    try {
      const response = await apiRequest(
        `/riders/${profile.riderId}/offers/${offer.offer_id}/accept`,
        { method: 'POST', token }
      );
      setOffers((current) => current.filter((row) => row.offer_id !== offer.offer_id));
      setSuccess(`Offer accepted for order ${response.data.orderId}.`);
    } catch (err) {
      if (err.status === 409) {
        setError(err.message === 'Offer has expired'
          ? 'The offer expired before it could be accepted.'
          : err.message);
        await loadOffers(profile.riderId);
      } else if (err.status === 401) {
        setError('Authentication expired. Log in again.');
      } else {
        setError(err.message);
      }
    } finally {
      setActingId(null);
    }
  };

  const rejectOffer = async (offer) => {
    setActingId(offer.offer_id);
    setError('');
    setSuccess('');
    try {
      await apiRequest(
        `/riders/${profile.riderId}/offers/${offer.offer_id}/reject`,
        { method: 'POST', token }
      );
      setOffers((current) => current.filter((row) => row.offer_id !== offer.offer_id));
      setSuccess('Offer rejected.');
    } catch (err) {
      if (err.status === 409) setError('The offer is no longer pending.');
      else setError(err.message);
      await loadOffers(profile.riderId);
    } finally {
      setActingId(null);
    }
  };

  if (loading) return <LoadingState label="Loading rider offers..." />;

  if (!profile) {
    return (
      <section className="dashboard-page">
        <div className="empty-state">
          <span className="eyebrow">Rider offers</span>
          <h1>Create your rider profile first</h1>
        </div>
      </section>
    );
  }

  return (
    <section className="dashboard-page">
      <div className="dashboard-heading">
        <span className="eyebrow">Rider offers</span>
        <h1>Active offers</h1>
        <p>Signed in as {user?.name}. Offers are refreshed every 15 seconds.</p>
      </div>

      {error ? <div className="form-error" role="alert">{error}</div> : null}
      {success ? <div className="success-state" role="status">{success}</div> : null}

      {offers.length === 0 ? (
        <Card title="No active offers" description="The backend returned an empty offers array.">
          <p className="placeholder-text">This list will update automatically while the page remains open.</p>
        </Card>
      ) : (
        <div className="offer-grid">
          {offers.map((offer) => (
            <Card
              key={offer.offer_id}
              title={`Order ${offer.order_id}`}
              eyebrow="Active offer"
            >
              <dl className="tracking-details">
                <div><dt>Offer ID</dt><dd>{offer.offer_id}</dd></div>
                <div><dt>Order ID</dt><dd>{offer.order_id}</dd></div>
              </dl>
              <div className="offer-actions">
                <button
                  className="button button-primary"
                  type="button"
                  disabled={actingId !== null}
                  onClick={() => acceptOffer(offer)}
                >
                  {actingId === offer.offer_id ? 'Accepting...' : 'Accept'}
                </button>
                <button
                  className="button button-quiet"
                  type="button"
                  disabled={actingId !== null}
                  onClick={() => rejectOffer(offer)}
                >
                  {actingId === offer.offer_id ? 'Working...' : 'Reject'}
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}
