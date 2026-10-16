export function Spinner({ className = '' }) {
  return <span className={`spinner ${className}`} aria-hidden="true" />;
}

/** fullHeight: ocupa toda la ventana para que el pie no "salte" cuando llega el contenido (CLS). */
export function PageLoader({ label = 'Cargando…', fullHeight = false }) {
  return (
    <div className={`page-loader ${fullHeight ? 'page-loader--full' : ''}`} role="status" aria-live="polite">
      <Spinner />
      <span>{label}</span>
    </div>
  );
}
