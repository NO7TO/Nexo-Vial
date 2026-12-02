// Piezas compartidas por las páginas del panel.
import { useEffect, useState } from 'react';
import { Alert } from '../../components/Alert.jsx';
import { Icon } from '../../components/Icon.jsx';
import { PageLoader } from '../../components/PageLoader.jsx';
import { formatDate, formatMoney, pluralDias } from '../../lib/format.js';

export function PanelHead({ kicker, title, children, actions }) {
  return (
    <header className="panel-head">
      <div>
        {kicker ? <p className="kicker">{kicker}</p> : null}
        <h1>{title}</h1>
        {children ? <div className="panel-head__text">{children}</div> : null}
      </div>
      {actions ? <div className="panel-head__actions">{actions}</div> : null}
    </header>
  );
}

/** Estados de carga y error comunes: devuelve un elemento o null si hay datos para mostrar. */
export function LoadState({ state, label = 'Cargando…' }) {
  if (state.status === 'loading') return <PageLoader label={label} />;
  if (state.status === 'error' && !state.data) {
    return (
      <Alert
        tone="danger"
        title="No pudimos cargar los datos"
        action={
          <button type="button" className="btn btn--sm btn--outline" onClick={state.reload}>
            Reintentar
          </button>
        }
      >
        {state.error?.message}
      </Alert>
    );
  }
  return null;
}

export const MODULO_ESTADO = {
  aprobado: { label: 'Aprobado', tag: 'tag--green' },
  evaluacion: { label: 'Falta la evaluación', tag: 'tag--teal' },
  en_curso: { label: 'Mirando el video', tag: 'tag--teal' },
  disponible: { label: 'Sin empezar', tag: '' },
  bloqueado: { label: 'Bloqueado', tag: 'tag--muted' },
};

export const VIDEO_ESTADO = {
  sin_video: { label: 'Sin video', tag: 'tag--muted' },
  subiendo: { label: 'Subiendo', tag: 'tag--amber' },
  procesando: { label: 'Procesando', tag: 'tag--amber' },
  listo: { label: 'Listo', tag: 'tag--green' },
  error: { label: 'Error', tag: 'tag--red' },
};

/** Estado del acceso de un usuario a un curso (respuesta de checkCourseAccess en la API). */
export function AccesoTag({ acceso }) {
  if (!acceso) return null;
  switch (acceso.motivo) {
    case 'staff':
      return <span className="tag tag--teal">Staff</span>;
    case 'curso_gratis':
      return <span className="tag tag--green">Curso gratis</span>;
    case 'acceso_activo':
      return (
        <span
          className={`tag ${acceso.dias_restantes <= 7 ? 'tag--amber' : 'tag--green'}`}
          title={`Vence el ${formatDate(acceso.fecha_expiracion)}`}
        >
          Vigente · {pluralDias(acceso.dias_restantes)}
        </span>
      );
    case 'acceso_expirado':
      return (
        <span className="tag tag--red" title={acceso.fecha_expiracion ? `Venció el ${formatDate(acceso.fecha_expiracion)}` : undefined}>
          Vencido
        </span>
      );
    case 'usuario_inactivo':
      return <span className="tag tag--muted">Cuenta inactiva</span>;
    default:
      return <span className="tag">Sin compra</span>;
  }
}

export function Pager({ pagina, paginas, onChange }) {
  if (!paginas || paginas <= 1) return null;
  return (
    <nav className="pager" aria-label="Páginas">
      <button type="button" className="btn btn--sm btn--outline" onClick={() => onChange(pagina - 1)} disabled={pagina <= 1}>
        <Icon name="arrowLeft" /> Anterior
      </button>
      <span>
        Página {pagina} de {paginas}
      </span>
      <button type="button" className="btn btn--sm btn--outline" onClick={() => onChange(pagina + 1)} disabled={pagina >= paginas}>
        Siguiente <Icon name="arrowRight" />
      </button>
    </nav>
  );
}

/** Buscador con espera de 300 ms para no consultar la API en cada tecla. */
export function SearchBox({ value, onChange, label = 'Buscar', placeholder = 'Nombre o email' }) {
  const [texto, setTexto] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => {
      if (texto !== value) onChange(texto);
    }, 300);
    return () => clearTimeout(t);
  }, [texto, value, onChange]);
  return (
    <label className="search">
      <span className="sr-only">{label}</span>
      <Icon name="search" size={18} />
      <input type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={placeholder} />
    </label>
  );
}

/** Mensajes de validación de la API ({ campo: [mensajes] }) como lista. */
export function ErrorList({ error }) {
  if (!error) return null;
  const mensajes = Object.values(error.code === 'datos_invalidos' ? (error.campos ?? {}) : {})
    .flat()
    .filter((m) => typeof m === 'string');
  return (
    <Alert tone="danger" title={error.message}>
      {mensajes.length ? (
        <ul className="error-list">
          {[...new Set(mensajes)].map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      ) : null}
    </Alert>
  );
}

/**
 * Botón que pide una segunda confirmación en el lugar (sin ventanas emergentes).
 * variant 'danger' (borrar, quitar) o 'ok' (acciones que no destruyen nada, como publicar).
 */
export function ConfirmButton({
  children,
  confirmLabel,
  warning,
  onConfirm,
  disabled,
  className = 'btn btn--outline',
  variant = 'danger',
}) {
  const [abierto, setAbierto] = useState(false);
  if (!abierto) {
    return (
      <button type="button" className={className} onClick={() => setAbierto(true)} disabled={disabled}>
        {children}
      </button>
    );
  }
  return (
    <div className={`confirm ${variant === 'ok' ? 'confirm--ok' : ''}`} role="group" aria-label="Confirmación">
      {warning ? <p>{warning}</p> : null}
      <div className="confirm__actions">
        <button
          type="button"
          className={`btn btn--sm ${variant === 'ok' ? 'btn--primary' : 'btn--danger'}`}
          onClick={() => {
            setAbierto(false);
            onConfirm();
          }}
        >
          {confirmLabel}
        </button>
        <button type="button" className="btn btn--sm btn--ghost" onClick={() => setAbierto(false)}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

/** Selector del curso con el que se trabaja (módulos, alumnos, videos). */
export function CursoSelect({ cursos, value, onChange, label = 'Curso' }) {
  if (!cursos?.length) return null;
  return (
    <label className="course-select">
      <span className="course-select__label">{label}</span>
      <select className="field__input field__input--sm" value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
        {cursos.map((c) => (
          <option key={c.id} value={c.id}>
            {c.titulo}
            {c.publicado ? '' : ' (borrador)'}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Avisos sobre Mercado Pago para quien define precios. */
export function MercadoPagoAviso({ mercadopago }) {
  if (!mercadopago) return null;
  if (!mercadopago.habilitado) {
    return (
      <Alert tone="warning" title="Mercado Pago sin configurar" className="mb">
        Hasta que se carguen las credenciales en el servidor (ver docs/pagos.md), los alumnos ven un botón para escribirles en lugar del
        pago.
      </Alert>
    );
  }
  if (mercadopago.prueba) {
    return (
      <Alert tone="warning" title="Mercado Pago en modo de prueba" className="mb">
        Los pagos no son reales. Cambiá a las credenciales de producción antes de vender.
      </Alert>
    );
  }
  return null;
}

/** Precio de un curso para las listas del panel. */
export function PrecioTag({ curso }) {
  if (curso.gratis) return <span className="tag tag--green">Gratis</span>;
  if (!(curso.precio > 0)) {
    return (
      <span className="tag tag--amber" title="Sin precio no se puede comprar">
        Sin precio
      </span>
    );
  }
  return (
    <span className="tag">
      {formatMoney(curso.precio, curso.moneda)} · {pluralDias(curso.dias_acceso)}
    </span>
  );
}
