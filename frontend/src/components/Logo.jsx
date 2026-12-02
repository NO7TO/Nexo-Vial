/**
 * Logo de Nexo Vial. Las imágenes salen del logo original (public/brand, ver docs/marca).
 * variant: "color" (fondos claros) · "white" (fondos oscuros) · "white-all" (sobre el degradé)
 * · "auto" (según el tema: a color en claro, con «NEXO» en blanco en oscuro).
 */
const SRC = {
  color: '/brand/logo-horizontal.webp',
  white: '/brand/logo-horizontal-blanco.webp',
  'white-all': '/brand/logo-horizontal-blanco-total.webp',
};

export function Logo({ variant = 'color', size = 'md', className = '' }) {
  if (variant === 'auto') {
    // Las dos versiones van en la página y el CSS muestra la del tema (sin esperar a React).
    return (
      <>
        <Logo variant="color" size={size} className={`logo--tema-claro ${className}`} />
        <Logo variant="white" size={size} className={`logo--tema-oscuro ${className}`} />
      </>
    );
  }
  return (
    <img
      className={`logo ${size === 'sm' ? 'logo--sm' : ''} ${className}`}
      src={SRC[variant] ?? SRC.color}
      alt="Nexo Vial"
      width="225"
      height="40"
      decoding="async"
    />
  );
}

/** Isotipo (la «N» de la ruta). Decorativo salvo que se indique un texto alternativo. */
export function LogoMark({ size = 40, alt = '', className = '' }) {
  return (
    <img
      className={`logo-mark ${className}`}
      src="/brand/isotipo.webp"
      alt={alt}
      width={size}
      height={size}
      style={{ width: size, height: size }}
      decoding="async"
    />
  );
}
