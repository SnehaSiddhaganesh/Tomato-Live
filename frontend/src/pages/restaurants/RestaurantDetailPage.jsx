import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { apiRequest } from '../../api/client';
import LoadingState from '../../components/LoadingState';
import ErrorState from '../../components/ErrorState';
import { useCart } from '../../context/CartContext';
import Modal from '../../components/Modal';

export default function RestaurantDetailPage() {
  const { restaurantId } = useParams();
  const [detail, setDetail] = useState(null);
  const [menu, setMenu] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const { addItem } = useCart();
  const [conflictOpen, setConflictOpen] = useState(false);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [restaurant, items] = await Promise.all([
          apiRequest(`/restaurants/${restaurantId}`),
          apiRequest(`/restaurants/${restaurantId}/menu`),
        ]);
        setDetail(restaurant.data);
        setMenu(items.data || []);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [restaurantId]);

  if (loading) return (
    <section>
      <div className="detail-skeleton">
        <span /><span /><span />
      </div>
      <div className="menu-grid skeleton-grid">
        {[1, 2, 3, 4].map((item) => <div className="menu-card skeleton-card" key={item}><span /><span /></div>)}
      </div>
    </section>
  );
  if (error) return <ErrorState message={error} />;
  if (!detail) return null;

  return (
    <section>
      <div className="section-heading">
        <div>
          <span className="eyebrow">{detail.isOpen ? 'Open now' : 'Currently closed'}</span>
          <h1>{detail.name}</h1>
          <p>{detail.address}</p>
        </div>
      </div>
      {menu.length === 0 ? (
        <div className="empty-state"><h2>No menu items available</h2></div>
      ) : (
        <div className="menu-grid">
          {menu.map((item) => (
            <article className="menu-card" key={item.id}>
              <div>
                <span className="menu-category">Menu</span>
                <h2>{item.name}</h2>
                {item.description ? <p>{item.description}</p> : null}
              </div>
              <div className="menu-card-side">
                <strong>₹{item.price}</strong>
                <button
                  className="button button-primary"
                  type="button"
                  disabled={!item.isAvailable}
                  onClick={() => {
                    const result = addItem({
                      restaurantId: detail.id,
                      restaurantName: detail.name,
                      item,
                    });
                    if (result.conflict) setConflictOpen(true);
                  }}
                >
                  {item.isAvailable ? 'Add to cart' : 'Unavailable'}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      <Modal open={conflictOpen} title="One restaurant at a time" onClose={() => setConflictOpen(false)}>
        <p>Your cart contains items from another restaurant. Clear it before adding items from this restaurant.</p>
      </Modal>
    </section>
  );
}
