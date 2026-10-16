import { Link, useSearchParams } from 'react-router';
import { Icon } from '../components/Icon.jsx';
import { Alert } from '../components/Alert.jsx';
import { RoadIllustration } from '../components/RoadIllustration.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { SITE, contactHref } from '../config/site.js';
import '../styles/landing.css';

const IMPACTOS = [
  { icon: 'people', titulo: 'Personas', texto: 'La seguridad de los trabajadores y del resto de los usuarios de la vía.' },
  { icon: 'box', titulo: 'Bienes', texto: 'Vehículos, carga y equipamiento de la organización.' },
  { icon: 'route', titulo: 'Continuidad', texto: 'El servicio, los contratos asumidos y la cadena productiva.' },
];

const PRINCIPIOS_MANEJO = [
  'Técnicas de conducción basadas en el conocimiento de las causas de los siniestros.',
  'Cortesía y consideración con peatones y ciclistas, los usuarios más vulnerables de la vía.',
  'Atención a la impulsividad de los niños, la distracción y la lentitud de las personas mayores.',
  'Un enfoque positivo y lógico para enfrentar situaciones adversas.',
];

const GESTION = [
  'Adecuación a los requisitos normativos',
  'Evaluación de los factores de riesgo vial',
  'Análisis de las rutas de servicio',
  'Evaluación de contexto',
  'Protocolos de uso y mantenimiento de los vehículos',
  'Requisitos para cada cargo',
  'Capacitación y adecuación de los cuadros funcionales',
  'Hábitos de uso de los elementos de seguridad',
  'Alcohol y otras drogas durante la conducción',
  'Plan integral de acciones de prevención',
  'Convenios de aplicación de los decretos que regulan la tarea',
  'Riesgos ergonómicos y ajuste del equipamiento del vehículo al conductor',
  'Registro y análisis de los incidentes viales',
  'Protocolo y plan de actuación post siniestro',
];

const METODO = [
  { titulo: 'Conocer, advertir y prever el riesgo', texto: 'Reconocer a tiempo los factores de riesgo para evaluarlos y corregirlos.' },
  { titulo: 'Conocimiento de la normativa', texto: 'Las reglas del tránsito como base de cada decisión al volante.' },
  { titulo: 'Conocimiento de tácticas de emergencia', texto: 'Saber cómo reaccionar cuando la situación cambia en segundos.' },
  { titulo: 'Desarrollo de la habilidad especial necesaria', texto: 'Técnicas acordes a cada vehículo, recorrido y tarea.' },
  { titulo: 'Adopción de hábitos de conducción segura', texto: 'Atención, cortesía y estado de alerta permanente en cada viaje.' },
];

const PASOS = [
  { icon: 'user', titulo: 'Creá tu cuenta', texto: 'Con tu email o con tu cuenta de Google, en menos de un minuto.' },
  {
    icon: 'clock',
    titulo: `Accedé durante ${SITE.diasDeAcceso} días`,
    texto: 'Desde el registro tenés acceso a la serie de videos, a tu ritmo y desde cualquier dispositivo.',
  },
  {
    icon: 'shield',
    titulo: 'Aplicalo en cada viaje',
    texto: 'Contenidos breves y prácticos para incorporar hábitos de conducción segura.',
  },
];

const PROGRAMA = [
  { titulo: 'Seguridad vial en contexto', texto: 'El impacto de la siniestralidad en las personas y en la organización.' },
  { titulo: 'Manejo preventivo', texto: 'Estrategias, conocimiento y actitud para conducir de forma segura.' },
  {
    titulo: 'Conocer, advertir y prever el riesgo',
    texto: 'Identificar los factores de riesgo antes de que se conviertan en un siniestro.',
  },
  { titulo: 'Normativa y tácticas de emergencia', texto: 'La base de una conducción segura y de buenas decisiones.' },
  { titulo: 'Hábitos de conducción segura', texto: 'Cansancio, estrés, rutina y exceso de confianza.' },
  {
    titulo: 'Gestión de riesgos viales en la organización',
    texto: 'Módulo para organizaciones, habilitado por SACSEVI.',
    etiqueta: 'Organizaciones',
  },
];

const ADAPTACION = [
  { icon: 'route', titulo: 'Tipo de desplazamientos', texto: 'En misión o in itinere, urbanos o en ruta.' },
  { icon: 'building', titulo: 'Entorno', texto: 'Las condiciones en las que se desarrolla cada recorrido.' },
  { icon: 'wheel', titulo: 'Servicio, flota y personal', texto: 'Las características de los vehículos y de cada función.' },
];

const PREGUNTAS = [
  {
    p: '¿Cuánto tiempo tengo acceso a los videos?',
    r: `${SITE.diasDeAcceso} días desde que creás tu cuenta. En tu panel siempre vas a ver la fecha exacta de vencimiento.`,
  },
  { p: '¿Puedo ingresar con mi cuenta de Google?', r: 'Sí. Podés registrarte e ingresar con Google o con tu email y una contraseña.' },
  {
    p: '¿Qué necesito para ver los videos?',
    r: 'Solo un navegador actualizado (Chrome, Edge, Firefox o Safari) en tu computadora, tablet o celular. No hay que instalar nada.',
  },
  {
    p: '¿Qué pasa cuando vence el acceso?',
    r: 'Tu cuenta se desactiva automáticamente y dejás de ver los videos. Si necesitás más tiempo, escribinos y lo renovamos.',
  },
  {
    p: '¿Trabajan con empresas y organizaciones?',
    r: 'Sí. Adaptamos la capacitación y el asesoramiento al tipo de desplazamientos, el entorno, la flota y el personal de cada organización.',
  },
];

export default function Landing() {
  const { user, status } = useAuth();
  // Mientras se verifica una sesión recordada, asumimos que la persona ya tiene cuenta (evita un parpadeo del botón).
  const conCuenta = Boolean(user) || status === 'loading';
  const ctaTo = conCuenta ? '/app' : '/registro';
  const ctaLabel = conCuenta ? 'Ir a mis videos' : 'Crear mi cuenta';
  const [params] = useSearchParams();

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
            <p className="eyebrow">{SITE.nombreCompleto}</p>
            <h1 id="hero-title">
              La previsión es la habilidad de <span className="hl">anticipar</span>.
            </h1>
            <p className="hero__lead">
              Capacitación en manejo preventivo y gestión de riesgos viales para organizaciones con personal en la vía. Más de 20 años de
              experiencia en seguridad vial.
            </p>
            <div className="hero__actions">
              <Link className="btn btn--primary btn--lg" to={ctaTo}>
                {ctaLabel}
                <Icon name="arrowRight" />
              </Link>
              <a className="btn btn--ghost-light btn--lg" href="#servicios">
                Conocer los servicios
              </a>
            </div>
            <ul className="hero__points">
              <li>
                <Icon name="clock" /> {SITE.diasDeAcceso} días de acceso a la serie de videos
              </li>
              <li>
                <Icon name="lock" /> Ingreso con email o con Google
              </li>
              <li>
                <Icon name="devices" /> En computadora, tablet o celular
              </li>
            </ul>
          </div>
          <div className="hero__visual">
            <RoadIllustration />
            <div className="hero__card" aria-hidden="true">
              <span className="hero__card-play">
                <Icon name="play" size={18} />
              </span>
              <span>
                <strong>Módulo 2 · Manejo preventivo</strong>
                <small>Acceso activo · quedan {SITE.diasDeAcceso} días</small>
              </span>
            </div>
          </div>
        </div>
      </section>

      <section className="section" id="contexto" aria-labelledby="contexto-title">
        <div className="container context">
          <div className="context__text">
            <p className="kicker">Seguridad vial en contexto</p>
            <h2 id="contexto-title">Un siniestro vial nunca es solo un problema de tránsito</h2>
            <p>
              El aumento del volumen del tránsito y los múltiples factores que intervienen elevan la siniestralidad. Viajar a una velocidad
              inadecuada o hacer maniobras indebidas multiplica los riesgos: reconocerlos a tiempo es esencial para evaluarlos y
              corregirlos.
            </p>
            <p>
              Los incidentes viales —en misión o in itinere— generan ausentismo, daños materiales y pérdida de productividad, y afectan la
              imagen y la capacidad de respuesta de la organización frente a sus compromisos.
            </p>
          </div>
          <aside className="stat" aria-label="Dato de la Organización Mundial de la Salud">
            <p className="stat__number">1,2 millones</p>
            <p className="stat__text">de personas mueren cada año en el mundo por siniestros de tránsito.</p>
            <p className="stat__source">Fuente: Organización Mundial de la Salud (OMS).</p>
          </aside>
        </div>
        <div className="container">
          <ul className="impact-grid">
            {IMPACTOS.map((i) => (
              <li key={i.titulo} className="impact">
                <span className="impact__icon">
                  <Icon name={i.icon} size={24} />
                </span>
                <h3>{i.titulo}</h3>
                <p>{i.texto}</p>
              </li>
            ))}
          </ul>
          <p className="note">
            <Icon name="info" />
            La normativa de seguridad y salud laboral exige contemplar los riesgos de la movilidad vial: cada trabajador debe recibir una
            formación preventiva suficiente y adecuada a los riesgos de su puesto o función.
          </p>
        </div>
      </section>

      <section className="section section--tint" id="servicios" aria-labelledby="servicios-title">
        <div className="container">
          <header className="section__head">
            <p className="kicker">Servicios</p>
            <h2 id="servicios-title">Capacitación y asesoramiento a la medida de tu organización</h2>
          </header>
          <div className="services">
            <article className="service service--featured">
              <span className="service__icon">
                <Icon name="wheel" size={28} />
              </span>
              <h3>Capacitación en Manejo Preventivo</h3>
              <p>
                Un conjunto de estrategias que el conductor debe conocer y desarrollar para conducir de forma segura, teniendo en cuenta la
                falta de habilidad o de conocimiento de los demás usuarios de la vía. Diseñada según las características de cada grupo.
              </p>
              <ul className="checklist">
                {PRINCIPIOS_MANEJO.map((t) => (
                  <li key={t}>
                    <Icon name="check" /> {t}
                  </li>
                ))}
              </ul>
              <a className="service__link" href="#plataforma">
                Ver la capacitación online <Icon name="arrowRight" />
              </a>
            </article>

            <article className="service">
              <span className="service__icon">
                <Icon name="clipboard" size={28} />
              </span>
              <h3>Gestión de Riesgos Viales</h3>
              <p>
                Evaluación de los riesgos y asesoramiento para desarrollar una gestión integral de la seguridad vial, específica para tus
                actividades.
              </p>
              <ul className="checklist checklist--columns">
                {GESTION.map((t) => (
                  <li key={t}>
                    <Icon name="check" /> {t}
                  </li>
                ))}
              </ul>
              <a className="service__link" href={contactHref}>
                Solicitar una evaluación <Icon name="arrowRight" />
              </a>
            </article>
          </div>
        </div>
      </section>

      <section className="section section--dark" id="metodo" aria-labelledby="metodo-title">
        <div className="container">
          <header className="section__head section__head--center">
            <p className="kicker kicker--light">El método</p>
            <h2 id="metodo-title">Conocer, advertir y prever el riesgo</h2>
            <p>Nuestro método de prevención de siniestros de tránsito se apoya en cinco principios.</p>
          </header>
          <ol className="method">
            {METODO.map((m, i) => (
              <li key={m.titulo} className="method__item">
                <span className="method__badge" aria-hidden="true">
                  <span>{String(i + 1).padStart(2, '0')}</span>
                </span>
                <h3>{m.titulo}</h3>
                <p>{m.texto}</p>
              </li>
            ))}
          </ol>
          <blockquote className="motto">
            <p>Aprender para saber, saber para conocer, conocer para actuar y para prevenir.</p>
          </blockquote>
        </div>
      </section>

      <section className="section" id="plataforma" aria-labelledby="plataforma-title">
        <div className="container platform">
          <div>
            <p className="kicker">Capacitación online</p>
            <h2 id="plataforma-title">{SITE.diasDeAcceso} días para aprender a tu ritmo</h2>
            <p className="section__intro">Una serie de videos para incorporar el manejo preventivo, disponible apenas creás tu cuenta.</p>
            <ol className="steps">
              {PASOS.map((p, i) => (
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
            <Link className="btn btn--primary btn--lg" to={ctaTo}>
              {ctaLabel}
            </Link>
          </div>
          <div className="program">
            <h3 className="program__title">Contenido del programa</h3>
            <ol className="program__list">
              {PROGRAMA.map((m, i) => (
                <li key={m.titulo}>
                  <span className="program__num">{i + 1}</span>
                  <div>
                    <p className="program__name">
                      {m.titulo}
                      {m.etiqueta ? <span className="tag">{m.etiqueta}</span> : null}
                    </p>
                    <p className="program__desc">{m.texto}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section className="section section--tint" id="nosotros" aria-labelledby="nosotros-title">
        <div className="container about">
          <div>
            <p className="kicker">Nosotros</p>
            <h2 id="nosotros-title">Más de 20 años de experiencia en seguridad vial</h2>
            <p>
              Ponemos a disposición de cada organización servicios de capacitación adaptados a las necesidades específicas de sus equipos,
              junto con la evaluación de los riesgos y el asesoramiento para el desarrollo de una gestión integral de la seguridad vial.
            </p>
          </div>
          <ul className="about__list">
            {ADAPTACION.map((a) => (
              <li key={a.titulo}>
                <span className="impact__icon">
                  <Icon name={a.icon} size={22} />
                </span>
                <div>
                  <h3>{a.titulo}</h3>
                  <p>{a.texto}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="section" id="preguntas" aria-labelledby="preguntas-title">
        <div className="container faq">
          <header className="section__head">
            <p className="kicker">Preguntas frecuentes</p>
            <h2 id="preguntas-title">Antes de empezar</h2>
          </header>
          <div className="faq__list">
            {PREGUNTAS.map((q) => (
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
            <h2 id="cta-title">Empezá hoy tu capacitación en manejo preventivo</h2>
            <p>Creá tu cuenta y accedé a la serie de videos durante {SITE.diasDeAcceso} días.</p>
          </div>
          <div className="cta-band__actions">
            <Link className="btn btn--dark btn--lg" to={ctaTo}>
              {ctaLabel}
            </Link>
            {!conCuenta ? (
              <Link className="btn btn--outline-dark btn--lg" to="/ingresar">
                Ya tengo cuenta
              </Link>
            ) : null}
          </div>
        </div>
      </section>

      <section className="section section--dark contact" id="contacto" aria-labelledby="contacto-title">
        <div className="container contact__inner">
          <div>
            <p className="kicker kicker--light">Contacto</p>
            <h2 id="contacto-title">¿Querés capacitar a tu equipo?</h2>
            <p>Contanos cómo se mueve tu organización y te proponemos un plan de capacitación y gestión de riesgos a medida.</p>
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
