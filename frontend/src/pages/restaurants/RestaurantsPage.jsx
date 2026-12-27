import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../../api/client';
import LoadingState from '../../components/LoadingState';
import ErrorState from '../../components/ErrorState';

export default function RestaurantsPage() {
  const [restaurants, setRestaurants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ page: 1, limit: 20 });

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await apiRequest(`/restaurants?page=${page}&limit=20`);
      setRestaurants(response.data || []);
      setMeta(response.meta || { page, limit: 20 });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [page]);
  if (loading) return (
    <section>
      <div className="section-heading"><div><span className="eyebrow">Restaurant directory</span><h1>Choose your next meal</h1></div></div>
      <div className="card-grid skeleton-grid" aria-label="Loading restaurants">
        {[1, 2, 3].map((item) => <div className="restaurant-card skeleton-card" key={item}><span /><span /><span /></div>)}
      </div>
    </section>
  );
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <section>
      <div className="section-heading">
        <div>
          <span className="eyebrow">Restaurant directory</span>
          <h1>Choose your next meal</h1>
        </div>
      </div>
      {restaurants.length === 0 ? (
        <div className="empty-state">
          <h2>No visible restaurants yet</h2>
          <p>The backend returned an empty restaurant list.</p>
        </div>
      ) : (
        <>
          <div className="card-grid">
            {restaurants.map((restaurant) => (
              <Link
                className="restaurant-card"
                key={restaurant.id}
                to={`/restaurants/${restaurant.id}`}
              >
                <div className="restaurant-card-accent" />
                <h2>{restaurant.name}</h2>
                <p>{restaurant.address}</p>
                <div className="card-meta">
                  <span className={restaurant.isOpen ? 'open' : 'closed'}>
                    {restaurant.isOpen ? 'Open' : 'Closed'}
                  </span>
                </div>
              </Link>
            ))}
          </div>
          <div className="pagination">
            <button className="button button-quiet" type="button" disabled={meta.page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button>
            <span>Page {meta.page}</span>
            <button className="button button-quiet" type="button" disabled={restaurants.length < meta.limit} onClick={() => setPage((value) => value + 1)}>Next</button>
          </div>
        </>
      )}
    </section>
  );
}
