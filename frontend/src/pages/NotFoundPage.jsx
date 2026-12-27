import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <section className="empty-state">
      <span className="eyebrow">404</span>
      <h1>This page is not on the menu.</h1>
      <p>The route may not exist or may not be available to your account.</p>
      <Link className="button button-primary" to="/">Return home</Link>
    </section>
  );
}
