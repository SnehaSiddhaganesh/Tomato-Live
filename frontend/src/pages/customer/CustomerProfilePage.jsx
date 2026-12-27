import { useEffect, useState } from 'react';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import LoadingState from '../../components/LoadingState';
import ErrorState from '../../components/ErrorState';
import Card from '../../components/Card';

export default function CustomerProfilePage() {
  const { token, user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [form, setForm] = useState({
    name: '',
    defaultAddress: '',
    latitude: '',
    longitude: '',
  });

  const loadProfile = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await apiRequest('/customers/me', { token });
      setProfile(response.data);
      setForm({
        name: response.data.name || '',
        defaultAddress: response.data.defaultAddress || '',
        latitude: response.data.latitude === null ? '' : String(response.data.latitude),
        longitude: response.data.longitude === null ? '' : String(response.data.longitude),
      });
    } catch (err) {
      if (err.status === 404) {
        setProfile(null);
        setForm({
          name: user?.name || '',
          defaultAddress: '',
          latitude: '',
          longitude: '',
        });
      } else {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, [token]);

  const updateField = (event) => {
    setSuccess('');
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  };

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setSuccess('');

    const hasLatitude = form.latitude.trim() !== '';
    const hasLongitude = form.longitude.trim() !== '';
    if (hasLatitude !== hasLongitude) {
      setError('Latitude and longitude must be supplied together.');
      return;
    }

    let latitude;
    let longitude;
    if (hasLatitude) {
      latitude = Number(form.latitude);
      longitude = Number(form.longitude);
      if (
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        latitude < -90 ||
        latitude > 90 ||
        longitude < -180 ||
        longitude > 180
      ) {
        setError('Enter valid latitude and longitude coordinates.');
        return;
      }
    }

    const body = profile
      ? {
          name: form.name.trim(),
          defaultAddress: form.defaultAddress.trim(),
          ...(hasLatitude ? { latitude, longitude } : {}),
        }
      : {
          defaultAddress: form.defaultAddress.trim(),
          ...(hasLatitude ? { latitude, longitude } : {}),
        };

    if (!body.defaultAddress) {
      setError('A default address is required.');
      return;
    }

    setSaving(true);
    try {
      const response = await apiRequest(profile ? '/customers/me' : '/customers/me', {
        method: profile ? 'PATCH' : 'POST',
        token,
        body,
      });
      setProfile(response.data);
      setForm({
        name: response.data.name || '',
        defaultAddress: response.data.defaultAddress || '',
        latitude: response.data.latitude === null ? '' : String(response.data.latitude),
        longitude: response.data.longitude === null ? '' : String(response.data.longitude),
      });
      setSuccess(profile ? 'Profile updated.' : 'Profile created.');
    } catch (err) {
      if (err.status === 401) setError('Authentication expired. Log in again.');
      else setError(err.details?.length
        ? err.details.map((detail) => detail.message).join(' ')
        : err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState label="Loading customer profile..." />;

  return (
    <section className="dashboard-page">
      <div className="dashboard-heading">
        <span className="eyebrow">Customer profile</span>
        <h1>{profile ? 'Profile details' : 'Create your profile'}</h1>
        <p>{profile ? 'Update the fields stored by Tomato Live.' : 'A customer profile is required before profile-specific use.'}</p>
      </div>

      {error ? <ErrorState message={error} /> : null}

      <Card
        title={profile ? 'Account information' : 'New customer profile'}
        description="Only fields supported by the backend are shown."
      >
        {success ? <div className="success-state" role="status">{success}</div> : null}
        <form className="profile-form" onSubmit={submit}>
          {profile ? (
            <label>Name
              <input name="name" value={form.name} onChange={updateField} maxLength={100} />
            </label>
          ) : null}
          <label>Default address
            <textarea
              name="defaultAddress"
              value={form.defaultAddress}
              onChange={updateField}
              maxLength={500}
              required
              rows={4}
            />
          </label>
          <div className="coordinate-fields">
            <label>Latitude (optional)
              <input
                name="latitude"
                type="number"
                min="-90"
                max="90"
                step="0.000001"
                value={form.latitude}
                onChange={updateField}
              />
            </label>
            <label>Longitude (optional)
              <input
                name="longitude"
                type="number"
                min="-180"
                max="180"
                step="0.000001"
                value={form.longitude}
                onChange={updateField}
              />
            </label>
          </div>
          {profile ? (
            <dl className="profile-summary">
              <div><dt>Email</dt><dd>{profile.email}</dd></div>
              <div><dt>Phone</dt><dd>{profile.phone}</dd></div>
            </dl>
          ) : null}
          <button className="button button-primary" type="submit" disabled={saving}>
            {saving ? 'Saving...' : profile ? 'Save changes' : 'Create profile'}
          </button>
        </form>
      </Card>
    </section>
  );
}
