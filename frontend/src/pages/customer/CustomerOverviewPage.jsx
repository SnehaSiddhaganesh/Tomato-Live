import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import Card from '../../components/Card';
import LoadingState from '../../components/LoadingState';
import ErrorState from '../../components/ErrorState';

export default function CustomerOverviewPage() {
  const { token } = useAuth();
  const [profile, setProfile] = useState(null);
  const [profileMissing, setProfileMissing] = useState(false);
  const [latestOrder, setLatestOrder] = useState(null);
  const [restaurants, setRestaurants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    const load = async () => {
      setLoading(true);
      setError('');

      try {
        const [profileResult, restaurantResult] = await Promise.allSettled([
          apiRequest('/customers/me', { token }),
          apiRequest('/restaurants?page=1&limit=3'),
        ]);

        if (!active) return;

        if (profileResult.status === 'fulfilled') {
          setProfile(profileResult.value.data);
          setProfileMissing(false);
        } else if (profileResult.reason?.status === 404) {
          setProfile(null);
          setProfileMissing(true);
        } else {
          throw profileResult.reason;
        }

        if (restaurantResult.status === 'fulfilled') {
          setRestaurants(Array.from(restaurantResult.value.data || []).slice(0, 3));
        } else {
          setRestaurants([]);
        }

        try {
          const supportResult = await apiRequest('/support/ask', {
            method: 'POST',
            token,
            body: { question: 'What is the status of my latest order?' },
          });
          const orderId = supportResult?.data?.orderId;
          if (Number.isSafeInteger(orderId) && orderId > 0) {
            const orderResult = await apiRequest(`/orders/${orderId}`, { token });
            setLatestOrder(orderResult.data);
          } else {
            setLatestOrder(null);
          }
        } catch {
          setLatestOrder(null);
        }
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        if (active) setLoading(false);
      }
    };

    load();
    return () => {
      active = false;
    };
  }, [token]);

  if (loading) return <LoadingState label="Loading your customer overview..." />;
  if (error) return <ErrorState message={error} />;

  return (
    <section className="dashboard-page customer-overview">
      <div className="dashboard-heading">
        <span className="eyebrow">Customer overview</span>
        <h1>Good to see you</h1>
        <p>Profile, latest order and restaurant navigation.</p>
      </div>

      <div className="overview-grid">
        <Card
          title="Customer profile"
          eyebrow="Account"
          actions={
            <Link className="button button-secondary" to="/customer/profile">
              {profileMissing ? 'Create profile' : 'Manage profile'}
            </Link>
          }
        >
          {profileMissing ? (
            <p className="placeholder-text">No customer profile is created yet.</p>
          ) : profile ? (
            <dl className="tracking-details">
              <div><dt>Name</dt><dd>{profile.name}</dd></div>
              <div><dt>Default address</dt><dd>{profile.defaultAddress}</dd></div>
              <div><dt>Email</dt><dd>{profile.email}</dd></div>
              <div><dt>Phone</dt><dd>{profile.phone}</dd></div>
            </dl>
          ) : (
            <p className="placeholder-text">Profile information is unavailable.</p>
          )}
        </Card>

        <Card
          title={latestOrder ? `Latest order #${latestOrder.id}` : 'Latest order'}
          eyebrow="Order status"
          actions={
            latestOrder ? (
              <Link className="button button-primary" to={`/customer/orders/${latestOrder.id}`}>
                Track order
              </Link>
            ) : (
              <Link className="button button-secondary" to="/customer/restaurants">
                Browse restaurants
              </Link>
            )
          }
        >
          {latestOrder ? (
            <dl className="tracking-details">
              <div><dt>Status</dt><dd>{latestOrder.status}</dd></div>
              <div><dt>Payment</dt><dd>{latestOrder.paymentStatus}</dd></div>
              <div><dt>Total</dt><dd>{latestOrder.currency} {latestOrder.total}</dd></div>
              <div><dt>Updated</dt><dd>{latestOrder.updatedAt ? new Date(latestOrder.updatedAt).toLocaleString() : 'Not recorded'}</dd></div>
            </dl>
          ) : (
            <p className="placeholder-text">
              No latest order could be identified from the backend.
            </p>
          )}
        </Card>
      </div>

      <Card
        title="Restaurants"
        eyebrow="Explore"
        actions={
          <Link className="button button-primary" to="/customer/restaurants">
            View all restaurants
          </Link>
        }
      >
        {restaurants.length ? (
          <div className="overview-restaurant-list">
            {restaurants.map((restaurant) => (
              <Link
                className="overview-restaurant"
                key={restaurant.id}
                to={`/restaurants/${restaurant.id}`}
              >
                <div>
                  <strong>{restaurant.name}</strong>
                  <span>{restaurant.address}</span>
                </div>
                <span className={restaurant.isOpen ? 'open' : 'closed'}>
                  {restaurant.isOpen ? 'Open' : 'Closed'}
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <p className="placeholder-text">
            No visible restaurants are currently returned by the backend.
          </p>
        )}
      </Card>
    </section>
  );
}
