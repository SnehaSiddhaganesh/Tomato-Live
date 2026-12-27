import Card from '../../components/Card';

export default function DashboardPlaceholderPage({ title, eyebrow = 'Workspace', description, children }) {
  return (
    <section className="dashboard-page">
      <div className="dashboard-heading">
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {children || (
        <Card
          title="Ready for the next frontend module"
          description="This screen is intentionally empty until a matching backend capability is implemented."
        >
          <p className="placeholder-text">
            No sample records or fake API responses are shown.
          </p>
        </Card>
      )}
    </section>
  );
}
