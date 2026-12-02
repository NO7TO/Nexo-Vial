import { useEffect, useRef, useState } from 'react';
import { Alert } from './Alert.jsx';
import { Icon } from './Icon.jsx';

/**
 * Enlace de un solo uso (invitación o contraseña) para copiar y mandar por WhatsApp o email.
 * Si el navegador no deja copiar, queda seleccionado para copiarlo a mano.
 */
export function EnlaceCopiable({ id, label, url, children }) {
  const [copiado, setCopiado] = useState(false);
  const [error, setError] = useState(null);
  const campo = useRef(null);

  useEffect(() => {
    setCopiado(false);
    setError(null);
  }, [url]);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      setError(null);
    } catch {
      campo.current?.focus();
      campo.current?.select();
      setError('No pudimos copiarlo solo: quedó seleccionado, copialo con Ctrl+C (o mantené apretado en el celular).');
    }
  };

  return (
    <div className="reset-link">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <div className="reset-link__row">
        <input id={id} ref={campo} className="field__input field__input--sm" value={url} readOnly onFocus={(e) => e.target.select()} />
        <button type="button" className="btn btn--primary btn--sm" onClick={copiar}>
          <Icon name={copiado ? 'check' : 'clipboard'} /> {copiado ? 'Copiado' : 'Copiar'}
        </button>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {children}
    </div>
  );
}
