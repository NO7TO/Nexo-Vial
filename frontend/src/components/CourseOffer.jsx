// Piezas para presentar un curso a quien todavía no lo cursa: en la landing y en la página pública de cada curso.
import { Link } from 'react-router';
import { Icon } from './Icon.jsx';
import { contactHref } from '../config/site.js';
import { formatDuration, formatLongDuration, formatMoney, pluralDias, pluralModulos } from '../lib/format.js';

/** "Gratis", el precio formateado o null si todavía no tiene precio. */
export function precioDe(curso) {
  if (!curso) return null;
  if (curso.gratis) return 'Gratis';
  return curso.precio > 0 ? formatMoney(curso.precio, curso.moneda) : null;
}

/** Adónde lleva el botón principal de un curso: al curso (con sesión) o a crear la cuenta y volver a ese curso. */
export function ctaCurso(curso, conCuenta) {
  const destino = `/app/cursos/${curso.slug}`;
  if (conCuenta) return { to: destino, label: 'Ir al curso' };
  if (curso.gratis) return { to: `/registro?next=${encodeURIComponent(destino)}`, label: 'Empezar gratis' };
  if (precioDe(curso)) return { to: `/registro?next=${encodeURIComponent(destino)}`, label: 'Comprar el curso' };
  return { href: contactHref, label: 'Escribinos' };
}

function pasoCompra(curso, generico) {
  if (generico)
    return { icon: 'card', titulo: 'Elegí tu curso', texto: 'Cada curso se paga una sola vez con Mercado Pago, sin suscripción.' };
  if (curso?.gratis)
    return { icon: 'graduation', titulo: 'Empezá cuando quieras', texto: 'Este curso es gratis: con tu cuenta ya podés verlo.' };
  const dias = curso?.dias_acceso ?? 90;
  return { icon: 'card', titulo: 'Comprá el curso', texto: `Un único pago con Mercado Pago y ${pluralDias(dias)} de acceso.` };
}

/** Los pasos para empezar. `generico`: para el catálogo (sin los datos de un curso en particular). */
export function CourseSteps({ curso, generico = false }) {
  const pasos = [
    { icon: 'user', titulo: 'Creá tu cuenta', texto: 'Con tu email o con tu cuenta de Google, en menos de un minuto.' },
    pasoCompra(curso, generico),
    { icon: 'play', titulo: 'Mirá cada módulo', texto: 'Videos a tu ritmo, desde la computadora, la tablet o el celular.' },
    { icon: 'checkCircle', titulo: 'Respondé y avanzá', texto: 'Al aprobar cada evaluación se habilita el módulo siguiente.' },
  ];
  return (
    <ol className="steps">
      {pasos.map((p, i) => (
        <li key={p.titulo} className="step">
          <span className="step__icon">
            <Icon name={p.icon} size={22} />
          </span>
          <div>
            <h3>
              <span className="sr-only">Paso {i + 1}: </span>
              {p.titulo}
            </h3>
            <p>{p.texto}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function Cta({ cta, className }) {
  return cta.href ? (
    <a className={className} href={cta.href}>
      {cta.label}
    </a>
  ) : (
    <Link className={className} to={cta.to}>
      {cta.label}
    </Link>
  );
}

/** Tarjeta de precio con lo que incluye el curso y el botón principal. */
export function PriceCard({ curso, conCuenta }) {
  const precio = precioDe(curso);
  const dias = curso?.dias_acceso ?? 90;
  const duracion = curso?.duracion_segundos ?? 0;
  const cta = curso ? ctaCurso(curso, conCuenta) : { href: contactHref, label: 'Escribinos' };
  return (
    <aside className="price" aria-label="Precio del curso">
      <p className="price__label">{curso?.gratis ? 'Curso gratuito' : 'Acceso completo'}</p>
      <p className="price__amount">{precio ?? 'Consultá el precio'}</p>
      <p className="price__note">
        {curso?.gratis ? 'Solo necesitás una cuenta' : precio ? 'Pago único · sin suscripción' : 'Escribinos y te contamos'}
      </p>
      <ul className="price__list">
        <li>
          <Icon name="check" /> {curso?.modulos ? `${pluralModulos(curso.modulos)} en video` : 'Todos los módulos en video'}
          {duracion > 0 ? ` (${formatLongDuration(duracion)})` : ''}
        </li>
        <li>
          <Icon name="check" /> Evaluaciones para avanzar de módulo
        </li>
        {curso?.gratis ? null : (
          <>
            <li>
              <Icon name="check" /> {pluralDias(dias)} de acceso desde la compra
            </li>
            <li>
              <Icon name="check" /> Pago seguro con Mercado Pago
            </li>
          </>
        )}
      </ul>
      <Cta cta={cta} className="btn btn--primary btn--lg btn--block" />
    </aside>
  );
}

/** Temario: los módulos publicados, en orden. */
export function ProgramList({ modulos }) {
  return (
    <ol className="program">
      {modulos.map((m) => (
        <li key={m.id ?? m.titulo} className="program__item">
          <span className="program__num">{m.orden}</span>
          <div>
            {m.seccion ? <p className="program__section">{m.seccion}</p> : null}
            <h3 className="program__name">{m.titulo}</h3>
            {m.descripcion ? <p className="program__desc">{m.descripcion}</p> : null}
          </div>
          {m.duracion_segundos ? <span className="program__time">{formatDuration(m.duracion_segundos)}</span> : null}
        </li>
      ))}
    </ol>
  );
}

/** Tarjeta de un curso en el catálogo (cuando hay más de uno). */
export function CourseCard({ curso }) {
  const precio = precioDe(curso);
  const ver = `/cursos/${curso.slug}`;
  return (
    <li className="course-card">
      <div className="course-card__body">
        {curso.gratis ? <span className="tag tag--green course-card__tag">Gratis</span> : null}
        <h3 className="course-card__title">
          <Link to={ver}>{curso.titulo}</Link>
        </h3>
        {curso.descripcion ? <p className="course-card__desc">{curso.descripcion}</p> : null}
        <ul className="course-card__meta" aria-label="Datos del curso">
          <li>
            <Icon name="film" size={16} /> {pluralModulos(curso.modulos)}
          </li>
          {curso.duracion_segundos ? (
            <li>
              <Icon name="clock" size={16} /> {formatLongDuration(curso.duracion_segundos)}
            </li>
          ) : null}
          {!curso.gratis ? (
            <li>
              <Icon name="calendar" size={16} /> {pluralDias(curso.dias_acceso)} de acceso
            </li>
          ) : null}
        </ul>
      </div>
      <div className="course-card__foot">
        <span className="course-card__price">{precio ?? 'Consultá el precio'}</span>
        <Link className="btn btn--primary btn--sm" to={ver} aria-label={`Ver el curso «${curso.titulo}»`}>
          Ver el curso <Icon name="arrowRight" />
        </Link>
      </div>
    </li>
  );
}
