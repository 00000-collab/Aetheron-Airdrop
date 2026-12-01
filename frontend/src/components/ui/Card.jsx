export default function Card({ title, headerRight, children, className = '' }) {
  return (
    <section className={`ui-card ${className}`.trim()}>
      {(title || headerRight) && (
        <div className="ui-card-title">
          <span>{title}</span>
          {headerRight && <div>{headerRight}</div>}
        </div>
      )}
      {children}
    </section>
  );
}
