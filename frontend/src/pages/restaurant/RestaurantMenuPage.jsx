import { useEffect, useState } from 'react';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import LoadingState from '../../components/LoadingState';
import ErrorState from '../../components/ErrorState';
import Card from '../../components/Card';
import Modal from '../../components/Modal';

const emptyItem = {
  name: '',
  description: '',
  price: '',
  isAvailable: true,
};

export default function RestaurantMenuPage() {
  const { token } = useAuth();
  const [restaurants, setRestaurants] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [items, setItems] = useState([]);
  const [form, setForm] = useState(emptyItem);
  const [editingId, setEditingId] = useState(null);
  const [deleteItem, setDeleteItem] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadRestaurants = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await apiRequest('/restaurants/mine?page=1&limit=100', { token });
      const rows = response.data || [];
      setRestaurants(rows);
      if (rows.length) {
        setSelectedId(rows[0].id);
        await loadMenu(rows[0].id);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadMenu = async (restaurantId) => {
    setError('');
    try {
      const response = await apiRequest(`/restaurants/${restaurantId}/menu-items`, { token });
      setItems(response.data || []);
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => { loadRestaurants(); }, [token]);

  const selectRestaurant = async (restaurantId) => {
    setSelectedId(restaurantId);
    setEditingId(null);
    setForm(emptyItem);
    setLoading(true);
    await loadMenu(restaurantId);
    setLoading(false);
  };

  const updateField = (event) => {
    const { name, value, type, checked } = event.target;
    setSuccess('');
    setForm((current) => ({
      ...current,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  const validatePrice = (value) => /^\d{1,8}(\.\d{1,2})?$/.test(String(value));

  const submitItem = async (event) => {
    event.preventDefault();
    setError('');
    setSuccess('');
    if (!form.name.trim()) {
      setError('Menu item name is required.');
      return;
    }
    if (!validatePrice(form.price)) {
      setError('Price must contain at most two decimal places.');
      return;
    }
    setSaving(true);
    try {
      const body = {
        name: form.name.trim(),
        description: form.description.trim() ? form.description.trim() : null,
        price: String(form.price),
        isAvailable: Boolean(form.isAvailable),
      };
      const response = editingId
        ? await apiRequest(`/restaurants/${selectedId}/menu-items/${editingId}`, {
            method: 'PATCH',
            token,
            body,
          })
        : await apiRequest(`/restaurants/${selectedId}/menu-items`, {
            method: 'POST',
            token,
            body,
          });
      if (editingId) {
        setItems((current) =>
          current.map((item) => item.id === response.data.id ? response.data : item)
        );
        setSuccess('Menu item updated.');
      } else {
        setItems((current) => [...current, response.data].sort((left, right) => left.name.localeCompare(right.name)));
        setSuccess('Menu item added.');
      }
      setEditingId(null);
      setForm(emptyItem);
    } catch (err) {
      setError(err.details?.length
        ? err.details.map((detail) => detail.message).join(' ')
        : err.message);
    } finally {
      setSaving(false);
    }
  };

  const editItem = (item) => {
    setEditingId(item.id);
    setSuccess('');
    setError('');
    setForm({
      name: item.name || '',
      description: item.description || '',
      price: String(item.price),
      isAvailable: Boolean(item.isAvailable),
    });
  };

  const toggleAvailability = async (item) => {
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const response = await apiRequest(`/restaurants/${selectedId}/menu-items/${item.id}`, {
        method: 'PATCH',
        token,
        body: { isAvailable: !item.isAvailable },
      });
      setItems((current) =>
        current.map((row) => row.id === response.data.id ? response.data : row)
      );
      setSuccess(response.data.isAvailable ? 'Item is available.' : 'Item is unavailable.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteItem) return;
    setSaving(true);
    setError('');
    try {
      await apiRequest(`/restaurants/${selectedId}/menu-items/${deleteItem.id}`, {
        method: 'DELETE',
        token,
      });
      setItems((current) => current.filter((item) => item.id !== deleteItem.id));
      setDeleteItem(null);
      setSuccess('Menu item deleted.');
    } catch (err) {
      setDeleteItem(null);
      setError(err.status === 409
        ? 'This item has past orders. Set it unavailable instead of deleting it.'
        : err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState label="Loading restaurant menu..." />;
  if (!restaurants.length) {
    return (
      <section className="dashboard-page">
        <div className="empty-state">
          <span className="eyebrow">Restaurant menu</span>
          <h1>Create a restaurant first</h1>
          <p>The menu endpoint requires an owned restaurant ID.</p>
        </div>
      </section>
    );
  }

  return (
    <section className="dashboard-page">
      <div className="dashboard-heading">
        <span className="eyebrow">Restaurant menu</span>
        <h1>Menu management</h1>
      </div>

      {restaurants.length > 1 ? (
        <label className="restaurant-selector">Restaurant
          <select value={selectedId || ''} onChange={(event) => selectRestaurant(Number(event.target.value))}>
            {restaurants.map((restaurant) => (
              <option key={restaurant.id} value={restaurant.id}>{restaurant.name}</option>
            ))}
          </select>
        </label>
      ) : null}

      {error ? <div className="form-error" role="alert">{error}</div> : null}
      {success ? <div className="success-state" role="status">{success}</div> : null}

      <div className="menu-management-grid">
        <Card title={editingId ? 'Edit menu item' : 'Add menu item'}>
          <form className="profile-form" onSubmit={submitItem}>
            <label>Name
              <input name="name" value={form.name} onChange={updateField} maxLength={150} required />
            </label>
            <label>Description (optional)
              <textarea name="description" value={form.description} onChange={updateField} maxLength={500} rows={3} />
            </label>
            <label>Price
              <input name="price" value={form.price} onChange={updateField} inputMode="decimal" placeholder="149.90" required />
            </label>
            <label className="checkbox-field">
              <input name="isAvailable" type="checkbox" checked={form.isAvailable} onChange={updateField} />
              Available
            </label>
            <div className="form-actions">
              {editingId ? (
                <button className="button button-quiet" type="button" onClick={() => { setEditingId(null); setForm(emptyItem); }}>
                  Cancel
                </button>
              ) : null}
              <button className="button button-primary" type="submit" disabled={saving}>
                {saving ? 'Saving...' : editingId ? 'Save item' : 'Add item'}
              </button>
            </div>
          </form>
        </Card>

        <Card title="Menu items" description={`${items.length} item${items.length === 1 ? '' : 's'}`}>
          {items.length === 0 ? (
            <div className="empty-state compact">
              <h2>No menu items</h2>
              <p>Add the first item using the form.</p>
            </div>
          ) : (
            <div className="managed-menu-list">
              {items.map((item) => (
                <article className="managed-menu-item" key={item.id}>
                  <div>
                    <strong>{item.name}</strong>
                    {item.description ? <p>{item.description}</p> : null}
                    <span className={item.isAvailable ? 'open' : 'closed'}>
                      ₹{item.price} · {item.isAvailable ? 'Available' : 'Unavailable'}
                    </span>
                  </div>
                  <div className="managed-item-actions">
                    <button className="button button-quiet" type="button" onClick={() => toggleAvailability(item)} disabled={saving}>
                      {item.isAvailable ? 'Make unavailable' : 'Make available'}
                    </button>
                    <button className="button button-secondary" type="button" onClick={() => editItem(item)}>
                      Edit
                    </button>
                    <button className="button button-danger" type="button" onClick={() => setDeleteItem(item)}>
                      Delete
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Modal open={Boolean(deleteItem)} title="Delete menu item" onClose={() => setDeleteItem(null)}>
        <p>
          Delete <strong>{deleteItem?.name}</strong>? If this item has past orders, the backend may require
          making it unavailable instead.
        </p>
        <div className="modal-actions">
          <button className="button button-quiet" type="button" onClick={() => setDeleteItem(null)}>Cancel</button>
          <button className="button button-danger" type="button" onClick={confirmDelete} disabled={saving}>
            {saving ? 'Deleting...' : 'Delete item'}
          </button>
        </div>
      </Modal>
    </section>
  );
}
