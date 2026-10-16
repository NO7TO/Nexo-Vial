/** Emblema de SACSEVI: señal romboidal con una ruta en perspectiva. */
export function LogoMark({ size = 36, className }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      <rect x="7" y="7" width="26" height="26" rx="4.5" transform="rotate(45 20 20)" fill="#FFC531" stroke="#0D1B2A" strokeWidth="2" />
      <path d="M14.6 28.2 18.6 12.4M25.4 28.2 21.4 12.4" stroke="#0D1B2A" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M20 27.4v-2.8M20 21.6v-2.4M20 16.4v-1.8" stroke="#0D1B2A" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ light = true }) {
  return (
    <span className={`logo ${light ? 'logo--light' : 'logo--dark'}`}>
      <LogoMark />
      <span className="logo__text">
        <span className="logo__name">S.A.C.SE.VI.</span>
        <span className="logo__tag">Seguridad Vial</span>
      </span>
    </span>
  );
}
