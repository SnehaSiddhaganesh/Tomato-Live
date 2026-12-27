import { Link } from 'react-router-dom';

export default function UnauthorizedPage() {
  return (
    <section className="empty-state">
      <span className="eyebrow">Access denied</span>
      <h1>You do not have permission for this workspace.</h1>
      <Link className="button button-primary" to="/">Return home</Link>
    </section>
  );
}
