export default function Tooltip({ text, children }) {
  return (
    <span className="ui-tooltip-wrap" tabIndex={0}>
      {children}
      <span className="ui-tooltip-box" role="tooltip">
        {text}
      </span>
    </span>
  );
}
