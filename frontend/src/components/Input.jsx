export default function Input({ label, hint, error, className = '', ...props }) {
  return (
    <label className={`ui-field ${className}`}>
      {label ? <span>{label}</span> : null}
      <input {...props} aria-invalid={Boolean(error)} />
      {error ? <small className="field-error">{error}</small> : null}
      {!error && hint ? <small className="field-hint">{hint}</small> : null}
    </label>
  );
}
