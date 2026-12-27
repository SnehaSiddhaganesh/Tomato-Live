import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const navigationByRole = {
  CUSTOMER: [
    { to: '/customer', label: 'Overview', icon: '◎' },
    { to: '/customer/restaurants', label: 'Restaurants', icon: '⌂' },
    { to: '/customer/profile', label: 'Profile', icon: 'P' },
    { to: '/customer/support', label: 'AI Support', icon: '?' },
    { to: '/customer/payment', label: 'Payment status', icon: '₹' },
  ],
  RESTAURANT: [
    { to: '/restaurant', label: 'Overview', icon: '◎' },
    { to: '/restaurant/profile', label: 'Profile', icon: 'P' },
    { to: '/restaurant/menu', label: 'Menu', icon: 'M' },
  ],
  RIDER: [
    { to: '/rider', label: 'Overview', icon: '◎' },
    { to: '/rider/profile', label: 'Profile', icon: 'P' },
    { to: '/rider/offers', label: 'Offers', icon: 'O' },
  ],
  ADMIN: [
    { to: '/admin', label: 'Overview', icon: '◎' },
  ],
};

export default function DashboardLayout() {
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const items = navigationByRole[user?.role] || [];

  return (
    <div className="dashboard-shell">
      <aside className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-user">
          <span className="sidebar-avatar">{user?.name?.charAt(0)?.toUpperCase() || 'T'}</span>
          <div>
            <strong>{user?.name}</strong>
            <span>{user?.role}</span>
          </div>
        </div>
        <nav className="sidebar-nav" aria-label="Dashboard navigation">
          {items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === `/${user?.role?.toLowerCase()}`}
              onClick={() => setMobileOpen(false)}
            >
              <span className="sidebar-icon">{item.icon}</span>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <button className="button button-quiet sidebar-logout" type="button" onClick={logout}>
          Log out
        </button>
      </aside>

      {mobileOpen ? (
        <button
          className="sidebar-backdrop"
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      ) : null}

      <section className="dashboard-main">
        <div className="dashboard-mobile-bar">
          <button
            className="mobile-menu-button"
            type="button"
            aria-expanded={mobileOpen}
            aria-label="Open dashboard navigation"
            onClick={() => setMobileOpen(true)}
          >
            <span />
            <span />
            <span />
          </button>
          <strong>{user?.role?.toLowerCase()}</strong>
        </div>
        <Outlet />
      </section>
    </div>
  );
}
