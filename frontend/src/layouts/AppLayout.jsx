import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import Modal from '../components/Modal';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

const roleHome = (role) => {
  if (role === 'CUSTOMER') return '/customer';
  if (role === 'RESTAURANT') return '/restaurant';
  if (role === 'RIDER') return '/rider';
  if (role === 'ADMIN') return '/admin';
  return '/';
};

export default function AppLayout() {
  const { user, logout } = useAuth();
  const { cart, itemCount, subtotal, updateQuantity, removeItem, clearCart } = useCart();
  const [cartOpen, setCartOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const isDashboard = /^\/(customer|restaurant|rider|admin)(\/|$)/.test(location.pathname);
  return (
    <div className="app-shell">
      <header className="topbar">
        <Link className="brand" to="/" aria-label="Tomato Live home">
          <span className="brand-mark">T</span>
          <span>Tomato Live</span>
        </Link>
        <nav className="nav-links" aria-label="Primary navigation">
          <NavLink to="/restaurants">Restaurants</NavLink>
          {user ? <NavLink to={roleHome(user.role)}>Workspace</NavLink> : null}
        </nav>
        <div className="nav-actions">
          <button className="cart-button" type="button" onClick={() => setCartOpen(true)}>
            Cart <span>{itemCount}</span>
          </button>
          {user ? (
            <>
              <span className="user-chip">{user.name} · {user.role}</span>
              <button className="button button-quiet" type="button" onClick={logout}>Log out</button>
            </>
          ) : (
            <>
              <Link className="button button-quiet" to="/login">Log in</Link>
              <Link className="button button-primary" to="/register">Join now</Link>
            </>
          )}
        </div>
      </header>
      <main className="main-content">
        <Outlet />
      </main>
      {!isDashboard ? (
        <footer className="site-footer">
          <Link className="brand" to="/">
            <span className="brand-mark">T</span>
            <span>Tomato Live</span>
          </Link>
          <p>Fresh delivery, clear tracking.</p>
          <nav aria-label="Footer navigation">
            <Link to="/restaurants">Restaurants</Link>
            {user ? <Link to={roleHome(user.role)}>Workspace</Link> : <Link to="/login">Log in</Link>}
          </nav>
        </footer>
      ) : null}
      <Modal open={cartOpen} title="Your cart" onClose={() => setCartOpen(false)}>
        {!cart.restaurantId ? (
          <div className="empty-cart">
            <strong>Your cart is empty</strong>
            <p>Add a menu item to start an order.</p>
          </div>
        ) : (
          <>
            <div className="cart-restaurant">{cart.restaurantName}</div>
            <div className="cart-items">
              {cart.items.map((entry) => (
                <div className="cart-row" key={entry.menuItemId}>
                  <div>
                    <strong>{entry.name}</strong>
                    <span>₹{entry.price}</span>
                  </div>
                  <div className="quantity-control">
                    <button type="button" onClick={() => updateQuantity(entry.menuItemId, entry.quantity - 1)}>−</button>
                    <span>{entry.quantity}</span>
                    <button type="button" onClick={() => updateQuantity(entry.menuItemId, entry.quantity + 1)}>+</button>
                  </div>
                  <button
                    className="cart-remove"
                    type="button"
                    aria-label={`Remove ${entry.name}`}
                    onClick={() => removeItem(entry.menuItemId)}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
            <div className="cart-subtotal">
              <span>Subtotal</span>
              <strong>₹{subtotal.toFixed(2)}</strong>
            </div>
            <div className="cart-actions">
              <button className="button button-quiet" type="button" onClick={clearCart}>Clear cart</button>
              {user?.role === 'CUSTOMER' ? (
                <button
                  className="button button-primary"
                  type="button"
                  onClick={() => {
                    setCartOpen(false);
                    navigate('/checkout');
                  }}
                >
                  Continue to checkout
                </button>
              ) : (
                <Link className="button button-primary" to="/login" onClick={() => setCartOpen(false)}>
                  Log in as customer
                </Link>
              )}
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
