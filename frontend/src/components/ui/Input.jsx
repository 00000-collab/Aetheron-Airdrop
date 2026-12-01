import { useId } from 'react';

export default function Input({
  label,
  helper,
  error,
  onMax,
  maxLabel = 'MAX',
  className = '',
  ...props
}) {
  const id = useId();
  return (
    <div className="ui-field">
      {label && (
        <div className="ui-field-header">
          <label className="ui-label" htmlFor={id}>
            {label}
          </label>
        </div>
      )}
      <div className="ui-input-wrap">
        <input
          id={id}
          className={`ui-input ${error ? 'has-error' : ''} ${className}`.trim()}
          style={onMax ? { paddingRight: '4.2rem' } : undefined}
          aria-invalid={Boolean(error)}
          {...props}
        />
        {onMax && (
          <button type="button" className="ui-input-max" onClick={onMax}>
            {maxLabel}
          </button>
        )}
      </div>
      {error ? (
        <div className="ui-error-text" role="alert">
          {error}
        </div>
      ) : helper ? (
        <div className="ui-helper">{helper}</div>
      ) : null}
    </div>
  );
}
