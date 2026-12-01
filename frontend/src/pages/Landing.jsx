import { Link, useSearchParams } from 'react-router';
import { Icon } from '../components/Icon.jsx';
import { Alert } from '../components/Alert.jsx';
import { LogoMark } from '../components/Logo.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { useCurso } from '../hooks/useCurso.js';
import { SITE, contactHref, groupHref } from '../config/site.js';
import { formatDuration, formatLongDuration, formatMoney, pluralDias } from '../lib/format.js';
import '../styles/landing.css';

const QUE_HACEMOS = [
  { num: '01', titulo: 'Formación inicial', texto: 'Herramientas y competencias para quienes comienzan a enseñar conducción.' },
  { num: '02', titulo: 'Actualización', texto: 'Nuevas metodologías, contenidos y buenas prácticas para instructores en actividad.' },
  { num: '03', titulo: 'Asesoramiento', texto: 'Apoyo al desarrollo profesional y a la mejora de procesos en escuelas de conducir.' },
];

const CON_QUIENES = [
  { icon: 'graduation', titulo: 'Instructores', texto: 'Formación y desarrollo de competencias profesionales.' },
  { icon: 'building', titulo: 'Escuelas de conducir', texto: 'Actualización y fortalecimiento de sus equipos.' },
  { icon: 'people', titulo: 'Instituciones', texto: 'Colaboración en iniciativas de capacitación y seguridad vial.' },
];

const PRINCIPIOS = ['Compromiso', 'Innovación', 'Colaboración', 'Mejora continua'];

// Temario de respaldo mientras se carga (o si todavía no hay módulos publicados).
const TEMAS = [
  { titulo: 'El alumno como protagonista', texto: 'Entrevista inicial, plan personalizado y objetivos de la formación.' },
  { titulo: 'Psicología del aprendizaje', texto: 'Estrés y rendimiento, perfiles de conductores y la relación mente–cuerpo.' },
  { titulo: 'El vehículo', texto: 'Mantenimiento, inspección y preconducción.' },
  { titulo: 'Técnica de conducción', texto: 'Balance embrague/acelerador, marchas, dimensiones y circulación.' },
  { titulo: 'Maniobras', texto: 'Intersecciones, giros, estacionamiento, cambio de frente y marcha atrás.' },
  { titulo: 'Circulación urbana y en ruta', texto: 'Frenado, distancias de seguridad y adelantamientos.' },
];

function preguntas({ dias, precioTexto }) {
  return [
    {
      p: '¿Cómo funciona el curso?',
      r: 'Son módulos en video que se habilitan en orden. Al final de los módulos hay una evaluación corta: cuando la respondés bien, se desbloquea el módulo siguiente. Podés reintentarla las veces que necesites.',
    },
    {
      p: '¿Cuánto cuesta y cómo se paga?',
      r: `${precioTexto ? `${precioTexto}, en un único pago` : 'Es un único pago'} con Mercado Pago (tarjeta de crédito, débito o dinero en tu cuenta de Mercado Pago). No es una suscripción: no hay cobros automáticos.`,
    },
    {
      p: '¿Cuánto tiempo tengo acceso?',
      r: `${pluralDias(dias)} desde la compra. En tu panel siempre vas a ver la fecha exacta de vencimiento, y si necesitás más tiempo podés renovarlo.`,
    },
    { p: '¿Puedo ingresar con mi cuenta de Google?', r: 'Sí. Podés registrarte e ingresar con Google o con tu email y una contraseña.' },
    {
      p: '¿Qué necesito para ver los videos?',
      r: 'Solo un navegador actualizado (Chrome, Edge, Firefox o Safari) en tu computadora, tablet o celular. No hay que instalar nada.',
    },
    {
      p: '¿Capacitan a todo el equipo de una escuela de conducir?',
      r: 'Sí. Escribinos y armamos una propuesta para tu escuela: cantidad de instructores, acompañamiento y asesoramiento en los procesos de enseñanza.',
    },
  ];
}

/** Vista previa del curso (decorativa): así se ve el avance por módulos. */
function CoursePreview({ modulos }) {
  const items = (modulos?.length ? modulos.slice(0, 3).map((m) => m.titulo) : TEMAS.slice(0, 3).map((t) => t.titulo)).map((titulo, i) => ({
    titulo,
    estado: ['aprobado', 'actual', 'bloqueado'][i],
  }));
  return (
    <div className="preview" aria-hidden="true">
      <div className="preview__head">
        <LogoMark size={36} />
        <div>
          <strong>Mi curso</strong>
          <span>2 de {modulos?.length || 30} módulos aprobados</span>
        </div>
      </div>
      <div className="progress">
        <div className="progress__bar" style={{ width: '22%' }} />
      </div>
      <ol className="preview__list">
        {items.map((it, i) => (
          <li key={it.titulo} className={`preview__item preview__item--${it.estado}`}>
            <span className="preview__num">{it.estado === 'aprobado' ? <Icon name="check" size={16} /> : i + 1}</span>
            <span className="preview__title">{it.titulo}</span>
            {it.estado === 'aprobado' ? <span className="tag tag--green">Aprobado</span> : null}
            {it.estado === 'actual' ? <span className="tag tag--teal">Evaluación</span> : null}
            {it.estado === 'bloqueado' ? <Icon name="lock" size={16} className="preview__lock" /> : null}
          </li>
        ))}
      </ol>
      <div className="preview__quiz">
        <p className="preview__q">¿Qué relaciona la ley de Yerkes-Dodson?</p>
        <span className="preview__opt">La velocidad y la distancia de frenado</span>
        <span className="preview__opt preview__opt--ok">
          <Icon name="checkCircle" size={16} /> El nivel de activación y el rendimiento
        </span>
      </div>
    </div>
  );
}

export default function Landing() {
  const { user, status } = useAuth();
  const { data } = useCurso();
  const [params] = useSearchParams();

  // Mientras se verifica una sesión recordada, asumimos que la persona ya tiene cuenta (evita un parpadeo del botón).
  const conCuenta = Boolean(user) || status === 'loading';
  const ctaTo = conCuenta ? '/app' : '/registro';
  const ctaLabel = conCuenta ? 'Ir a mi curso' : 'Empezar ahora';

  const curso = data?.curso;
  const modulos = data?.modulos ?? [];
  const dias = curso?.dias_acceso ?? 90;
  const precioTexto = curso?.precio > 0 ? formatMoney(curso.precio, curso.moneda) : null;
  const duracionTotal = modulos.reduce((acc, m) => acc + (m.duracion_segundos ?? 0), 0);

  const pasos = [
    { icon: 'user', titulo: 'Creá tu cuenta', texto: 'Con tu email o con tu cuenta de Google, en menos de un minuto.' },
    { icon: 'card', titulo: 'Comprá el curso', texto: `Un único pago con Mercado Pago y ${pluralDias(dias)} de acceso.` },
    { icon: 'play', titulo: 'Mirá cada módulo', texto: 'Videos a tu ritmo, desde la computadora, la tablet o el celular.' },
    { icon: 'checkCircle', titulo: 'Respondé y avanzá', texto: 'Al aprobar cada evaluación se habilita el módulo siguiente.' },
  ];

  return (
    <>
      {params.get('cuenta') === 'eliminada' ? (
        <div className="container landing-notice">
          <Alert tone="success" title="Eliminamos tu cuenta">
            Tus datos personales se borraron de la plataforma.
          </Alert>
        </div>
      ) : null}

      <section className="hero" aria-labelledby="hero-title">
        <div className="container hero__grid">
          <div className="hero__copy">
            <p className="kicker kicker--light">{SITE.bajada}</p>
            <h1 id="hero-title">Formación profesional para instructores de manejo</h1>
            <p className="hero__lead">
              Unimos experiencia y conocimiento para acompañar el desarrollo profesional de instructores y escuelas de conducir. Un curso
              online por módulos en video, con evaluaciones para avanzar.
            </p>
            <div className="hero__actions">
              <Link className="btn btn--light btn--lg" to={ctaTo}>
                {ctaLabel}
                <Icon name="arrowRight" />
              </Link>
              <a className="btn btn--ghost-light btn--lg" href="#programa">
                Ver el programa
              </a>
            </div>
            <ul className="hero__points">
              <li>
                <Icon name="film" /> {modulos.length ? `${modulos.length} módulos en video` : 'Módulos en video'}
              </li>
              <li>
                <Icon name="checkCircle" /> Evaluaciones para avanzar
              </li>
              <li>
                <Icon name="clock" /> {pluralDias(dias)} de acceso
              </li>
            </ul>
          </div>
          <div className="hero__visual">
            <CoursePreview modulos={modulos} />
          </div>
        </div>
      </section>

      <section className="section" id="nosotros" aria-labelledby="nosotros-title">
        <div className="container about">
          <div className="about__text">
            <p className="kicker">Quiénes somos</p>
            <h2 id="nosotros-title">Una propuesta de integración y evolución en la formación vial</h2>
            <p>
              Nexo Vial nace para reunir experiencia y conocimiento y ponerlos al servicio del desarrollo profesional de instructores y
              escuelas de conducir.
            </p>
            <p>
              Somos una marca moderna, colaborativa y comprometida con una enseñanza de conducción cada vez más profesional: el examen es
              parte del proceso, no el objetivo. El objetivo es formar conductores seguros y eficientes.
            </p>
            <ul className="pillars" aria-label="Nuestros pilares">
              <li>Formación</li>
              <li>Profesionalización</li>
              <li>Seguridad vial</li>
            </ul>
          </div>
          <div className="about__cards">
            <article className="purpose">
              <span className="purpose__icon">
                <Icon name="target" size={24} />
              </span>
              <h3>Misión</h3>
              <p>
                Contribuir a la formación y actualización continua de instructores de manejo, promoviendo conocimientos, habilidades
                pedagógicas y criterios de seguridad vial.
              </p>
            </article>
            <article className="purpose purpose--teal">
              <span className="purpose__icon">
                <Icon name="compass" size={24} />
              </span>
              <h3>Visión</h3>
              <p>
                Ser una referencia en Uruguay en el desarrollo profesional de instructores y en la mejora continua de la enseñanza de
                conducción.
              </p>
            </article>
          </div>
        </div>
      </section>

      <section className="section section--tint" id="servicios" aria-labelledby="servicios-title">
        <div className="container">
          <header className="section__head">
            <p className="kicker">Qué hacemos</p>
            <h2 id="servicios-title">Programas para fortalecer la calidad de la enseñanza</h2>
            <p className="section__intro">Aprendizaje práctico, enfoque humano y cultura preventiva.</p>
          </header>
          <ol className="services">
            {QUE_HACEMOS.map((s) => (
              <li key={s.num} className="service">
                <span className="service__num" aria-hidden="true">
                  {s.num}
                </span>
                <h3>{s.titulo}</h3>
                <p>{s.texto}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="section" id="curso" aria-labelledby="curso-title">
        <div className="container course">
          <div>
            <p className="kicker">Curso online</p>
            <h2 id="curso-title">{curso?.titulo ?? 'Capacitación a instructores de escuelas de conducir'}</h2>
            <p className="section__intro">
              Un recorrido completo por el rol del instructor: desde la normativa de tránsito, la entrevista inicial y el plan personalizado
              de cada alumno hasta la circulación en ruta y el examen, con el alumno como protagonista.
            </p>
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
          </div>
          <aside className="price" aria-label="Precio del curso">
            <p className="price__label">Acceso completo</p>
            <p className="price__amount">{precioTexto ?? 'Consultá el precio'}</p>
            <p className="price__note">{precioTexto ? 'Pago único · sin suscripción' : 'Escribinos y te contamos'}</p>
            <ul className="price__list">
              <li>
                <Icon name="check" /> {modulos.length ? `${modulos.length} módulos en video` : 'Todos los módulos en video'}
                {duracionTotal > 0 ? ` (${formatLongDuration(duracionTotal)})` : ''}
              </li>
              <li>
                <Icon name="check" /> Evaluaciones para avanzar de módulo
              </li>
              <li>
                <Icon name="check" /> {pluralDias(dias)} de acceso desde la compra
              </li>
              <li>
                <Icon name="check" /> Pago seguro con Mercado Pago
              </li>
            </ul>
            {precioTexto ? (
              <Link className="btn btn--primary btn--lg btn--block" to={conCuenta ? '/app' : '/registro'}>
                {conCuenta ? 'Ir a mi curso' : 'Comprar el curso'}
              </Link>
            ) : (
              <a className="btn btn--primary btn--lg btn--block" href={contactHref}>
                Escribinos
              </a>
            )}
          </aside>
        </div>
      </section>

      <section className="section section--tint" id="programa" aria-labelledby="programa-title">
        <div className="container">
          <header className="section__head">
            <p className="kicker">Programa</p>
            <h2 id="programa-title">{modulos.length ? `${modulos.length} módulos, en este orden` : 'Lo que vas a recorrer'}</h2>
          </header>
          {modulos.length ? (
            <ol className="program">
              {modulos.map((m) => (
                <li key={m.id} className="program__item">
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
          ) : (
            <ol className="program">
              {TEMAS.map((t, i) => (
                <li key={t.titulo} className="program__item">
                  <span className="program__num">{i + 1}</span>
                  <div>
                    <h3 className="program__name">{t.titulo}</h3>
                    <p className="program__desc">{t.texto}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>

      <section className="section" id="con-quienes" aria-labelledby="con-quienes-title">
        <div className="container">
          <header className="section__head section__head--center">
            <p className="kicker">Con quiénes trabajamos</p>
            <h2 id="con-quienes-title">Formación para cada actor de la enseñanza vial</h2>
          </header>
          <ul className="audience">
            {CON_QUIENES.map((a) => (
              <li key={a.titulo} className="audience__item">
                <span className="audience__icon">
                  <Icon name={a.icon} size={26} />
                </span>
                <h3>{a.titulo}</h3>
                <p>{a.texto}</p>
              </li>
            ))}
          </ul>
          <div className="principles">
            <p className="principles__title">Nuestros principios</p>
            <ul>
              {PRINCIPIOS.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="section section--tint" id="preguntas" aria-labelledby="preguntas-title">
        <div className="container faq">
          <header className="section__head">
            <p className="kicker">Preguntas frecuentes</p>
            <h2 id="preguntas-title">Antes de empezar</h2>
          </header>
          <div className="faq__list">
            {preguntas({ dias, precioTexto }).map((q) => (
              <details key={q.p} className="faq__item">
                <summary>{q.p}</summary>
                <p>{q.r}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="cta-band" aria-labelledby="cta-title">
        <div className="container cta-band__inner">
          <div>
            <h2 id="cta-title">{SITE.eslogan}</h2>
            <p>Sumate a una enseñanza de conducción cada vez más profesional.</p>
          </div>
          <div className="cta-band__actions">
            <Link className="btn btn--light btn--lg" to={ctaTo}>
              {ctaLabel}
            </Link>
            {!conCuenta ? (
              <Link className="btn btn--ghost-light btn--lg" to="/ingresar">
                Ya tengo cuenta
              </Link>
            ) : null}
          </div>
        </div>
      </section>

      <section className="section contact" id="contacto" aria-labelledby="contacto-title">
        <div className="container contact__inner">
          <div>
            <p className="kicker">Contacto</p>
            <h2 id="contacto-title">¿Querés capacitar al equipo de tu escuela?</h2>
            <p>Contanos cuántos instructores son y cómo trabajan, y te proponemos un plan de formación y acompañamiento.</p>
            <a className="btn btn--primary" href={groupHref}>
              Pedir una propuesta <Icon name="arrowRight" />
            </a>
          </div>
          <ul className="contact__list">
            <li>
              <a className="contact__item" href={contactHref}>
                <Icon name="mail" size={22} />
                <span>
                  <small>Email</small>
                  {SITE.contacto.email}
                </span>
              </a>
            </li>
            {SITE.contacto.telefono ? (
              <li>
                <a className="contact__item" href={`tel:${SITE.contacto.telefono.replace(/\s+/g, '')}`}>
                  <Icon name="phone" size={22} />
                  <span>
                    <small>Teléfono</small>
                    {SITE.contacto.telefono}
                  </span>
                </a>
              </li>
            ) : null}
            {SITE.contacto.whatsapp ? (
              <li>
                <a className="contact__item" href={`https://wa.me/${SITE.contacto.whatsapp}`} target="_blank" rel="noopener noreferrer">
                  <Icon name="chat" size={22} />
                  <span>
                    <small>WhatsApp</small>
                    Escribinos
                  </span>
                </a>
              </li>
            ) : null}
            {SITE.contacto.ciudad ? (
              <li className="contact__item contact__item--static">
                <Icon name="building" size={22} />
                <span>
                  <small>Ubicación</small>
                  {SITE.contacto.ciudad}
                </span>
              </li>
            ) : null}
          </ul>
        </div>
      </section>
    </>
  );
}
