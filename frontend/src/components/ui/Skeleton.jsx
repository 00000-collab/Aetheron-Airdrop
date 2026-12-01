export default function Skeleton({ width = '100%', height = '1.25rem', style = {} }) {
  return <div className="ui-skeleton" style={{ width, height, ...style }} aria-hidden="true" />;
}
