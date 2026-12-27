import { useEffect, useState } from 'react';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import LoadingState from '../../components/LoadingState';
import ErrorState from '../../components/ErrorState';
import Card from '../../components/Card';

const emptyForm = {
  name: '',
  phone: '',
  address: '',
  latitude: '',
  longitude: '',
};

export default function RestaurantProfilePage() {
  const { token, user } = useAuth();
  const [restaurants, setRestaurants] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await apiRequest('/restaurants/mine?page=1&limit=100', { token });
      const rows = response.data || [];
      setRestaurants(rows);
      if (rows.length) selectRestaurant(rows[0]);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const selectRestaurant = (restaurant) => {
    setSelectedId(restaurant.id);
    setForm({
      name: restaurant.name || '',
      phone: restaurant.phone || '',
      address: restaurant.address || '',
      latitude: String(restaurant.latitude),
      longitude: String(restaurant.longitude),
    });
  };

  useEffect(() => { load(); }, [token]);

  const updateField = (event) => {
    setSuccess('');
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  };

  const validate = () => {
    const latitude = Number(form.latitude);
    const longitude = Number(form.longitude);
    if (!form.name.trim()) return 'Restaurant name is required.';
    if (!form.address.trim()) return 'Restaurant address is required.';
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) return 'Enter valid latitude and longitude coordinates.';
    if (form.phone && !/^\+[1-9]\d{7,14}$/.test(form.phone)) {
      return 'Phone must include a country code, for example +919800000001.';
    }
    return '';
  };

  const save = async (event) => {
    event.preventEvent?.();
    event.preventDefault();
    setError('');
    setSuccess('');
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }
    setSaving(true);
    try {
      const body = {
        name: form.name.trim(),
        phone: form.phone.trim() || null,
        address: form.address.trim(),
        latitude: Number(form.latitude),
        longitude: Number(form.longitude),
      };
      const response = selectedId
        ? await apiRequest(`/restaurants/${selectedId}`, { method: 'PATCH', token, body })
        : await apiRequest('/restaurants', { method: 'POST', token, body });
      setSuccess(selectedId ? 'Restaurant updated.' : 'Restaurant created.');
      if (!selectedId) {
        await load();
      } else {
        setRestaurants((current) =>
          current.map((restaurant) => restaurant.id === response.data.id ? response.data : restaurant)
        );
        selectRestaurant(response.data);
      }
    } catch (err) {
      setError(err.details?.length
        ? err.details.map((detail) => detail.message).join(' ')
        : err.message);
    } finally {
      setSaving(false);
    }
  };

  const setOpen = async (isOpen) => {
    if (!selectedId) return;
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const response = await apiRequest(`/restaurants/${selectedId}`, {
        method: 'PATCH',
        token,
        body: { isOpen },
      });
      setRestaurants((current) =>
        current.map((restaurant) => restaurant.id === response.data.id ? response.data : restaurant)
      );
      selectRestaurant(response.data);
      setSuccess(isOpen ? 'Restaurant is open.' : 'Restaurant is closed.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState label="Loading restaurant profile..." />;
  if (error && !restaurants.length) return <ErrorState message={error} onRetry={load} />;

  return (
    <section className="dashboard-page">
      <div className="dashboard-heading">
        <span className="eyebrow">Restaurant profile</span>
        <h1>{restaurants.length ? 'Manage restaurant' : 'Create restaurant'}</h1>
        <p>Signed in as {user?.name}.</p>
      </div>

      {error ? <div className="form-error" role="alert">{error}</div> : null}
      {success ? <div className="success-state" role="status">{success}</div> : null}

      {user?.status === 'PENDING' ? (
        <div className="form-error" role="status">
          This restaurant account is pending approval. It will not appear in public restaurant
          listings until an administrator approves the account and the restaurant is opened.
        </div>
      ) : null}

      {restaurants.length > 1 ? (
        <label className="restaurant-selector">Restaurant
          <select
            value={selectedId || ''}
            onChange={(event) => {
              const restaurant = restaurants.find((row) => String(row.id) === event.target.value);
              if (restaurant) selectRestaurant(restaurant);
            }}
          >
            {restaurants.map((restaurant) => (
              <option key={restaurant.id} value={restaurant.id}>{restaurant.name}</option>
            ))}
          </select>
        </label>
      ) : null}

      <div className="restaurant-profile-grid">
        <Card title={selectedId ? 'Restaurant details' : 'New restaurant'}>
          <form className="profile-form" onSubmit={save}>
            <label>Name
              <input name="name" value={form.name} onChange={updateField} maxLength={150} required />
            </label>
            <label>Phone (optional)
              <input name="phone" value={form.phone} onChange={updateField} placeholder="+919800000001" />
            </label>
            <label>Address
              <textarea name="address" value={form.address} onChange={updateField} maxLength={500} required rows={3} />
            </label>
            <div className="coordinate-fields">
              <label>Latitude
                <input name="latitude" type="number" min="-90" max="90" step="0.000001" value={form.latitude} onChange={updateField} required />
              </label>
              <label>Longitude
                <input name="longitude" type="number" min="-180" max="180" step="0.000001" value={form.longitude} onChange={updateField} required />
              </label>
            </div>
            <button className="button button-primary" type="submit" disabled={saving}>
              {saving ? 'Saving...' : selectedId ? 'Save restaurant' : 'Create restaurant'}
            </button>
          </form>
        </Card>

        {selectedId ? (
          <Card title="Availability" description="Controls whether the restaurant is open.">
            {(() => {
              const selected = restaurants.find((row) => row.id === selectedId);
              return (
                <>
                  <div className={`availability-banner ${selected?.isOpen ? 'open' : 'closed'}`}>
                    {selected?.isOpen ? 'Open' : 'Closed'}
                  </div>
                  <button
                    className={`button ${selected?.isOpen ? 'button-quiet' : 'button-primary'} button-full`}
                    type="button"
                    disabled={saving}
                    onClick={() => setOpen(!selected?.isOpen)}
                  >
                    {selected?.isOpen ? 'Close restaurant' : 'Open restaurant'}
                  </button>
                </>
              );
            })()}
          </Card>
        ) : null}
      </div>
    </section>
  );
}
