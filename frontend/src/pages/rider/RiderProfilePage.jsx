import { useEffect, useState } from 'react';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import LoadingState from '../../components/LoadingState';
import ErrorState from '../../components/ErrorState';
import Card from '../../components/Card';

export default function RiderProfilePage() {
  const { token, user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState({ vehicleType: '', capacity: '1' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [locationLoading, setLocationLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [locationStatus, setLocationStatus] = useState('');

  const loadProfile = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await apiRequest('/riders/me', { token });
      setProfile(response.data);
      setForm({
        vehicleType: response.data.vehicleType || '',
        capacity: String(response.data.capacity),
      });
    } catch (err) {
      if (err.status === 404) {
        setProfile(null);
        setForm({ vehicleType: '', capacity: '1' });
      } else {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadProfile(); }, [token]);

  const updateField = (event) => {
    setSuccess('');
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  };

  const submitProfile = async (event) => {
    event.preventDefault();
    setError('');
    setSuccess('');
    const capacity = Number(form.capacity);
    if (!form.vehicleType.trim()) {
      setError('Vehicle type is required.');
      return;
    }
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 100) {
      setError('Capacity must be a whole number from 1 to 100.');
      return;
    }
    setSaving(true);
    try {
      const body = { vehicleType: form.vehicleType.trim(), capacity };
      const response = await apiRequest('/riders/me', {
        method: profile ? 'PATCH' : 'POST',
        token,
        body,
      });
      setProfile(response.data);
      setForm({
        vehicleType: response.data.vehicleType,
        capacity: String(response.data.capacity),
      });
      setSuccess(profile ? 'Rider profile updated.' : 'Rider profile created.');
    } catch (err) {
      setError(err.details?.length
        ? err.details.map((detail) => detail.message).join(' ')
        : err.message);
    } finally {
      setSaving(false);
    }
  };

  const setAvailability = async (availabilityStatus) => {
    if (!profile) return;
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const response = await apiRequest('/riders/me/availability', {
        method: 'PATCH',
        token,
        body: { availabilityStatus },
      });
      setProfile(response.data);
      setSuccess(`Availability set to ${availabilityStatus}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const requestLocation = () => {
    if (!profile) {
      setLocationStatus('Create your rider profile before sending location.');
      return;
    }
    if (!navigator.geolocation) {
      setLocationStatus('Browser geolocation is not supported.');
      return;
    }
    setLocationLoading(true);
    setLocationStatus('Waiting for location permission...');
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const latitude = position.coords.latitude;
        const longitude = position.coords.longitude;
        try {
          const response = await apiRequest(`/riders/${profile.riderId}/location`, {
            method: 'POST',
            token,
            body: { latitude, longitude },
          });
          setLocationStatus(`Location updated at ${response.data.lastSeenAt}.`);
          setProfile((current) => ({
            ...current,
            lastLocationTimestamp: response.data.lastSeenAt,
          }));
        } catch (err) {
          setLocationStatus(err.message);
        } finally {
          setLocationLoading(false);
        }
      },
      (geoError) => {
        setLocationLoading(false);
        setLocationStatus(geoError.code === geoError.PERMISSION_DENIED
          ? 'Location permission was denied.'
          : geoError.message || 'Unable to obtain browser location.');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  if (loading) return <LoadingState label="Loading rider profile..." />;

  return (
    <section className="dashboard-page">
      <div className="dashboard-heading">
        <span className="eyebrow">Rider workspace</span>
        <h1>{profile ? 'Rider profile' : 'Create rider profile'}</h1>
        <p>Signed in as {user?.name}.</p>
      </div>

      {error ? <div className="form-error" role="alert">{error}</div> : null}
      {success ? <div className="success-state" role="status">{success}</div> : null}

      <div className="rider-profile-grid">
        <Card title={profile ? 'Vehicle and capacity' : 'New rider profile'}>
          <form className="profile-form" onSubmit={submitProfile}>
            <label>Vehicle type
              <input name="vehicleType" value={form.vehicleType} onChange={updateField} maxLength={50} required />
            </label>
            <label>Capacity
              <input name="capacity" type="number" min="1" max="100" step="1" value={form.capacity} onChange={updateField} required />
            </label>
            <button className="button button-primary" type="submit" disabled={saving}>
              {saving ? 'Saving...' : profile ? 'Save profile' : 'Create profile'}
            </button>
          </form>
        </Card>

        {profile ? (
          <>
            <Card title="Availability" description="Availability may require a fresh GPS location.">
              <div className={`availability-banner ${profile.availabilityStatus === 'AVAILABLE' ? 'open' : 'closed'}`}>
                {profile.availabilityStatus}
              </div>
              <div className="availability-actions">
                <button
                  className="button button-primary"
                  type="button"
                  disabled={saving || profile.availabilityStatus === 'AVAILABLE'}
                  onClick={() => setAvailability('AVAILABLE')}
                >
                  Available
                </button>
                <button
                  className="button button-quiet"
                  type="button"
                  disabled={saving || profile.availabilityStatus === 'UNAVAILABLE'}
                  onClick={() => setAvailability('UNAVAILABLE')}
                >
                  Unavailable
                </button>
              </div>
              <dl className="profile-summary rider-summary">
                <div><dt>Current workload</dt><dd>{profile.currentWorkload}</dd></div>
                <div><dt>Capacity</dt><dd>{profile.capacity}</dd></div>
                <div><dt>Last location</dt><dd>{profile.lastLocationTimestamp || 'Not recorded'}</dd></div>
              </dl>
            </Card>

            <Card title="GPS location" description="Coordinates are sent only after browser permission.">
              <button className="button button-primary" type="button" onClick={requestLocation} disabled={locationLoading}>
                {locationLoading ? 'Requesting location...' : 'Share current location'}
              </button>
              {locationStatus ? <p className="location-status" role="status">{locationStatus}</p> : null}
            </Card>
          </>
        ) : null}
      </div>
    </section>
  );
}
