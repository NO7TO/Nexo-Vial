import { Icon } from './Icon.jsx';

const ICONS = { info: 'info', success: 'check', warning: 'alert', danger: 'alert' };

/** Mensaje destacado. role="alert" para errores (se anuncian al instante a lectores de pantalla). */
export function Alert({ tone = 'info', title, children, action, className = '' }) {
  return (
    <div className={`alert alert--${tone} ${className}`} role={tone === 'danger' ? 'alert' : 'status'}>
      <Icon name={ICONS[tone]} size={22} className="alert__icon" />
      <div className="alert__body">
        {title ? <p className="alert__title">{title}</p> : null}
        {children ? <div className="alert__text">{children}</div> : null}
      </div>
      {action ? <div className="alert__action">{action}</div> : null}
    </div>
  );
}
