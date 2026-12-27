export default function ErrorState({ message, onRetry }) {
  return (
    <div className="error-state" role="alert">
      <strong>Something went wrong</strong>
      <p>{message}</p>
      {onRetry ? <button className="button button-quiet" type="button" onClick={onRetry}>Try again</button> : null}
    </div>
  );
}
