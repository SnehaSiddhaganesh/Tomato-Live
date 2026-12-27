import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';

export default function HomePage() {
  const [restaurants, setRestaurants] = useState([]);
  useEffect(() => {
    apiRequest('/restaurants?page=1&limit=3')
      .then((response) => setRestaurants(response.data || []))
      .catch(() => setRestaurants([]));
  }, []);
  return (
    <>
    <section className="hero">
      <div className="hero-copy">
        <span className="eyebrow">Local flavor, live delivery</span>
        <h1>Good food deserves to arrive <em>right on time.</em></h1>
        <p>Explore live restaurant menus, track orders, and keep every delivery moving.</p>
        <div className="hero-actions">
          <Link className="button button-primary button-large" to="/restaurants">Browse restaurants</Link>
          <Link className="button button-secondary button-large" to="/register">Create account</Link>
        </div>
      </div>
      <div className="hero-card" aria-label="Tomato Live platform overview">
        <div className="hero-card-top">
          <span className="status-dot" />
          <span>Live delivery network</span>
        </div>
        <div className="hero-dish">
          <div className="dish-orb">TL</div>
          <div>
            <strong>Fresh from nearby kitchens</strong>
            <span>Restaurant · Rider · Customer</span>
          </div>
        </div>
        <div className="hero-metrics">
          <div><strong>3</strong><span>role workspaces</span></div>
          <div><strong>Live</strong><span>order tracking</span></div>
        </div>
      </div>
    </section>
    {restaurants.length ? (
      <section className="home-restaurants">
        <div className="section-heading">
          <div>
            <span className="eyebrow">From the live directory</span>
            <h1>Restaurants to explore</h1>
          </div>
          <Link className="button button-secondary" to="/restaurants">View all</Link>
        </div>
        <div className="card-grid">
          {restaurants.map((restaurant) => (
            <Link className="restaurant-card" key={restaurant.id} to={`/restaurants/${restaurant.id}`}>
              <div className="restaurant-card-accent" />
              <h2>{restaurant.name}</h2>
              <p>{restaurant.address}</p>
              <div className="card-meta"><span className={restaurant.isOpen ? 'open' : 'closed'}>{restaurant.isOpen ? 'Open' : 'Closed'}</span></div>
            </Link>
          ))}
        </div>
      </section>
    ) : null}
    </>
  );
}
