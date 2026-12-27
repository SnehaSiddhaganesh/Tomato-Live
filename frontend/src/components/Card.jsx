export default function Card({ title, eyebrow, description, children, actions, className = '' }) {
  return (
    <article className={`ui-card ${className}`}>
      {(eyebrow || title) ? (
        <header className="ui-card-header">
          {eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}
          {title ? <h2>{title}</h2> : null}
          {description ? <p>{description}</p> : null}
        </header>
      ) : null}
      {children ? <div className="ui-card-body">{children}</div> : null}
      {actions ? <footer className="ui-card-actions">{actions}</footer> : null}
    </article>
  );
}
