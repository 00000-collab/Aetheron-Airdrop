export default function Badge({ children, variant = 'neutral', dot = false }) {
  return (
    <span className={`ui-badge ui-badge-${variant}`}>
      {dot && (
        <span
          className={`health-dot ${variant === 'success' ? 'online' : 'offline'}`}
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
}
