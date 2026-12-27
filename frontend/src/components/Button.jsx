export default function Button({
  children,
  variant = 'primary',
  full = false,
  className = '',
  type = 'button',
  ...props
}) {
  return (
    <button
      type={type}
      className={`button button-${variant} ${full ? 'button-full' : ''} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
