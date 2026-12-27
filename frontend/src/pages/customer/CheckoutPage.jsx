import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { apiRequest } from '../../api/client';

export default function CheckoutPage() {
  const navigate = useNavigate();
  const { token, user } = useAuth();
  const {
    cart,
    itemCount,
    subtotal,
    beginCheckoutAttempt,
    resetCheckoutKey,
    clearCart,
  } = useCart();
  const [address, setAddress] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!cart.restaurantId || cart.items.length === 0) {
    return (
      <section className="checkout-page">
        <div className="empty-state">
          <span className="eyebrow">Checkout</span>
          <h1>Your cart is empty</h1>
          <Link className="button button-primary" to="/customer/restaurants">Browse restaurants</Link>
        </div>
      </section>
    );
  }

  const updateAddress = (event) => {
    resetCheckoutKey();
    setAddress(event.target.value);
  };

  const updateCoordinate = (setter) => (event) => {
    resetCheckoutKey();
    setter(event.target.value);
  };

  const submit = async (event) => {
    event.preventDefault();
    setError('');

    if (!address.trim()) {
      setError('Delivery address is required.');
      return;
    }

    const hasLatitude = latitude.trim() !== '';
    const hasLongitude = longitude.trim() !== '';
    if (hasLatitude !== hasLongitude) {
      setError('Delivery latitude and longitude must be provided together.');
      return;
    }

    let deliveryLatitude;
    let deliveryLongitude;
    if (hasLatitude) {
      deliveryLatitude = Number(latitude);
      deliveryLongitude = Number(longitude);
      if (
        !Number.isFinite(deliveryLatitude) ||
        !Number.isFinite(deliveryLongitude) ||
        deliveryLatitude < -90 ||
        deliveryLatitude > 90 ||
        deliveryLongitude < -180 ||
        deliveryLongitude > 180
      ) {
        setError('Enter valid latitude and longitude coordinates.');
        return;
      }
    }

    const body = {
      restaurantId: cart.restaurantId,
      items: cart.items.map((entry) => ({
        menuItemId: entry.menuItemId,
        quantity: entry.quantity,
      })),
      deliveryAddress: address.trim(),
      ...(hasLatitude
        ? { deliveryLatitude, deliveryLongitude }
        : {}),
    };

    const checkoutKey = beginCheckoutAttempt();
    setLoading(true);
    try {
      const response = await apiRequest('/orders', {
        method: 'POST',
        token,
        headers: { 'Idempotency-Key': checkoutKey },
        body,
      });
      const orderId = response?.data?.id;
      if (!Number.isSafeInteger(orderId) || orderId <= 0) {
        throw new Error('The order was created but the server returned no valid order ID.');
      }
      clearCart();
      navigate(`/customer/orders/${orderId}`, { replace: true });
    } catch (err) {
      if (err.status === 401) {
        setError('Authentication expired or is missing. Log in again before placing the order.');
      } else if (err.status === 400) {
        setError(err.details?.length
          ? err.details.map((detail) => detail.message).join(' ')
          : err.message);
      } else if (err.status === 409) {
        setError('Duplicate request: this idempotency key was already used with a different checkout. Keep the cart unchanged and retry only the same request.');
      } else if (err.status === undefined) {
        setError('Network error: the server could not be reached. The checkout key is retained; retry safely.');
      } else {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="checkout-page">
      <div className="checkout-heading">
        <span className="eyebrow">Customer checkout</span>
        <h1>Delivery details</h1>
        <p>Prices and totals are confirmed by the backend when the order is created.</p>
      </div>

      <div className="checkout-grid">
        <form className="checkout-card" onSubmit={submit}>
          {error ? <div className="form-error" role="alert">{error}</div> : null}
          <label>Delivery address
            <textarea
              value={address}
              onChange={updateAddress}
              maxLength={500}
              required
              rows={4}
              placeholder="House, street and area"
            />
          </label>

          <div className="coordinate-fields">
            <label>Delivery latitude (optional)
              <input
                type="number"
                min="-90"
                max="90"
                step="0.000001"
                value={latitude}
                onChange={updateCoordinate(setLatitude)}
                placeholder="19.997500"
              />
            </label>
            <label>Delivery longitude (optional)
              <input
                type="number"
                min="-180"
                max="180"
                step="0.000001"
                value={longitude}
                onChange={updateCoordinate(setLongitude)}
                placeholder="73.789800"
              />
            </label>
          </div>

          <button className="button button-primary button-full" type="submit" disabled={loading || user?.role !== 'CUSTOMER'}>
            {loading ? 'Placing order...' : 'Place order'}
          </button>
        </form>

        <aside className="checkout-summary">
          <span className="eyebrow">Summary</span>
          <h2>{cart.restaurantName}</h2>
          <div className="summary-items">
            {cart.items.map((entry) => (
              <div key={entry.menuItemId}>
                <span>{entry.quantity} × {entry.name}</span>
                <strong>₹{(Number(entry.price) * entry.quantity).toFixed(2)}</strong>
              </div>
            ))}
          </div>
          <div className="cart-subtotal">
            <span>Displayed subtotal</span>
            <strong>₹{subtotal.toFixed(2)}</strong>
          </div>
          <small>{itemCount} item{itemCount === 1 ? '' : 's'} · No payment is initiated here</small>
        </aside>
      </div>
    </section>
  );
}
