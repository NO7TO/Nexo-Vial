# Nexo Vial · Instituto de Formación Vial

Sitio de **Nexo Vial** y plataforma de **cursos online** (el primero: **«Capacitación a instructores de escuelas de conducir»**): módulos en video que se habilitan en orden, con una evaluación que hay que aprobar para avanzar, pago por curso con **Mercado Pago**, **instructores y escuelas que compran accesos para sus alumnos**, videos en **Bunny Stream** y un panel para el equipo.

![Landing](docs/img/landing.webp)

| Mi curso | Evaluación |
| --- | --- |
| ![Mi curso](docs/img/curso.webp) | ![Evaluación](docs/img/evaluacion.webp) |

| Panel · módulos | Panel · editor de preguntas |
| --- | --- |
| ![Módulos](docs/img/panel-modulos.webp) | ![Editor](docs/img/panel-editor.webp) |

## Qué incluye

| Área | Implementación |
| --- | --- |
| Marca | Logo, colores (azul, celeste, verde agua, blanco) y tipografía Montserrat, con **modo oscuro** en azul noche que sigue al sistema o se elige con el interruptor del encabezado ([docs/diseno.md](docs/diseno.md)) |
| Cursos | Varios cursos, cada uno con su nombre, descripción, dirección (`/cursos/…`), precio, moneda y días de acceso. Se compran por separado (comprar uno no habilita los demás) y también pueden ser gratuitos. Se crean, renombran, ordenan y publican desde **Panel → Cursos**. Con un solo curso la landing lo presenta completo; con varios, muestra el catálogo |
| Módulos | Cada módulo es de un curso (y se puede mover a otro). Un video por módulo. Se habilitan en orden: para pasar al siguiente hay que ver el video (al menos el 90 %) y aprobar la evaluación. El avance del video se valida contra el tiempo real, así que no alcanza con adelantarlo. Un módulo sin preguntas se aprueba al terminar el video |
| Evaluaciones | Preguntas de opción múltiple (2 a 6 opciones numeradas, una correcta) corregidas en el servidor. Si no aprueba, solo ve qué preguntas falló; al aprobar ve las respuestas correctas y las explicaciones |
| Contenido del curso | `backend/src/content/curso.js`: los 11 módulos teóricos con sus preguntas. Se cargan como borradores; desde el panel se sube cada video y se publica |
| Roles | **Alumno** (cursa), **instructor** (escuela o instructor de manejo: compra accesos y anota a sus alumnos), **editor** (módulos, preguntas, videos y avance de los alumnos) y **administrador** (además cursos, usuarios, cupos, pagos y accesos) |
| Instructores | En **Mis alumnos** compran cupos (accesos a un curso) con Mercado Pago, anotan alumnos con nombre y email (también pegando una lista) y ven su avance en esos cursos. Si un alumno no tenía cuenta, se le crea y le llega una invitación para elegir su contraseña; si faltan cupos al anotar, los que faltan se pagan en ese momento. El admin también les agrega cupos (por ejemplo, pagados por transferencia) |
| Videos | [Bunny Stream](docs/videos.md): subida directa desde el panel (reanudable), reproductor con enlaces firmados que vencen y webhook de codificación |
| Pagos | [Mercado Pago Checkout Pro](docs/pagos.md): pago único por curso que habilita ese curso por los días que tenga configurados (por defecto 90), o compra de cupos de un instructor; con confirmación por webhook y al volver al sitio. Los reembolsos quitan el acceso (o anulan los cupos) |
| Cuentas | Email y contraseña o Google (Passport + PKCE), sesión en cookie httpOnly, contraseña olvidada (enlace por email o generado desde el panel), exportar y eliminar datos (RGPD) |
| Tareas automáticas | El acceso a cada curso vence solo en su fecha; cada noche se informa cuántos vencieron (y opcionalmente se eliminan las cuentas inactivas tras `PURGE_AFTER_DAYS`) |
| Tests | 190 de backend (Vitest + Supertest + MongoDB) y 63 de frontend (Testing Library) |

## Cómo avanza un alumno

```mermaid
flowchart LR
  R[Crea su cuenta] --> K[Elige un curso]
  K --> C[Lo compra con Mercado Pago]
  C -->|webhook o vuelta al sitio| A[Acceso a ese curso por sus días]
  K -->|curso gratuito| A
  I[Su instructor lo anota y usa un cupo] -->|invitación por email: elige su contraseña| A
  A --> V[Mira el video del módulo]
  V -->|90 % visto| E{Evaluación}
  E -->|no aprueba| V2[Ve qué falló y reintenta] --> E
  E -->|aprueba| S[Se habilita el módulo siguiente]
  V -->|módulo sin preguntas| S
```

## Puesta en marcha local

Requisitos: **Node.js 24 LTS** (mínimo 22.22) y **MongoDB** (Docker o un cluster gratuito de Atlas). `ffmpeg` solo hace falta para generar los videos de ejemplo.

```bash
npm install                              # instala también backend/ y frontend/
cp backend/.env.example backend/.env     # completá JWT_SECRET y MONGODB_URI (en Windows: copy)
npm run db:up                            # MongoDB local con Docker (o usá Atlas)
npm run seed                             # primer curso con módulos de ejemplo + usuarios de prueba
npm run curso:importar                   # los 11 módulos teóricos (en borrador, en el primer curso)
npm run dev                              # API en :4000 y sitio en :5173
```

Usuarios de prueba (contraseña `Demo12345!`):

| Email | Situación |
| --- | --- |
| `alumno@nexovial.local` | Alumna con acceso: módulo 1 aprobado y video del 2 visto |
| `nuevo@nexovial.local` | Registrado, todavía no compró ningún curso |
| `vence@nexovial.local` | Acceso que vence en 5 días |
| `expirado@nexovial.local` | Acceso vencido |
| `instructor@nexovial.local` | Instructor (escuela): anotó a Lucía y tiene 4 cupos disponibles |
| `editor@nexovial.local` | Editor (panel de módulos y alumnos) |
| `admin@nexovial.local` | Administrador (además cursos, usuarios y pagos) |

Sin claves de Bunny ni de Mercado Pago el sitio funciona igual: se usan los videos de ejemplo y el botón de compra pasa a ser «Escribinos para comprar».

## Scripts

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | API + sitio con recarga automática |
| `npm test` | Tests de backend y frontend |
| `npm run build` | Build de producción del sitio (`frontend/dist`) |
| `npm run seed` | Primer curso con módulos de ejemplo (videos locales) + usuarios de prueba (no usar en producción) |
| `npm run curso:importar` | Crea los módulos de `backend/src/content/curso.js` que falten (en borrador, en el primer curso; con `-- --curso <dirección>`, en otro). Con `-- --actualizar` también actualiza títulos y preguntas de los existentes, sin tocar videos ni avance |
| `npm run user:role --prefix backend -- persona@mail.com admin` | Cambia el rol de un usuario (`alumno`, `instructor`, `admin`) |
| `npm run user:password --prefix backend -- persona@mail.com` | Pone una contraseña nueva (la pide sin mostrarla) y cierra las sesiones abiertas. Para emergencias: lo normal es «¿Olvidaste tu contraseña?» o el enlace del panel |
| `npm run access:extend --prefix backend -- persona@mail.com 90 --curso <dirección>` | Suma días de acceso a un curso (también se hace desde el panel, en la ficha del alumno) |
| `npm run job:expire --prefix backend` | Ejecuta una vez la tarea de vencimientos |
| `npm run media:samples --prefix backend` | Regenera los videos de ejemplo (requiere ffmpeg) |

## Estructura

```
nexovial/
├── backend/                    API Node.js + Express + Mongoose
│   ├── src/
│   │   ├── app.js              Middlewares, seguridad (CSP) y rutas
│   │   ├── server.js           Arranque, migraciones, contenido inicial y tarea nocturna
│   │   ├── content/curso.js    Módulos del curso y sus preguntas
│   │   ├── models/             Curso, Acceso (por curso), User, Modulo, Progreso, Pago
│   │   ├── routes/             auth, cursos y módulos, panel, pagos, webhooks, cuenta, streaming
│   │   ├── services/           Acceso, cursos, curso (desbloqueo, avance, corrección), migraciones, Bunny, Mercado Pago
│   │   ├── middleware/         Sesión y roles, validación, rate limit, CSRF, errores
│   │   └── scripts/            Seed, importar contenido, roles, accesos, videos de ejemplo
│   ├── media/                  Videos de ejemplo (desarrollo)
│   └── tests/
├── frontend/                   React 19 + Vite
│   ├── src/pages/              Landing, Curso (público), Mis cursos, Curso, Módulo, Pago, Mi cuenta, Privacidad
│   ├── src/pages/panel/        Resumen, Cursos, Módulos, Editor (video y preguntas), Asignar videos, Alumnos, Usuarios, Pagos
│   ├── src/components/         Reproductor (Bunny / local), Evaluación, AccessCard, Logo…
│   └── src/config/site.js      Datos de contacto y legales (completar)
└── docs/                       Despliegue, videos, pagos, API, Google, diseño, RGPD
```

## Documentación

- [Despliegue en Hostinger o Render](docs/despliegue.md) y variables de entorno
- [Videos con Bunny Stream](docs/videos.md)
- [Pagos con Mercado Pago](docs/pagos.md)
- [API](docs/api.md) · [Login con Google](docs/google-oauth.md) · [Diseño](docs/diseno.md) · [RGPD](docs/rgpd.md)

## Antes de vender

- [ ] Completar contacto, redes y datos legales en `frontend/src/config/site.js` (hoy tienen valores de ejemplo).
- [ ] Configurar Bunny Stream y subir los videos desde el panel ([docs/videos.md](docs/videos.md)).
- [ ] Revisar las preguntas de cada módulo en el panel y publicar los módulos.
- [ ] Cargar las credenciales de producción de Mercado Pago y definir el precio y los días de cada curso en **Panel → Cursos** ([docs/pagos.md](docs/pagos.md)).
- [ ] Poner tu email en `ADMIN_EMAILS` para entrar como administrador.
- [ ] Configurar el correo que manda los enlaces de «¿Olvidaste tu contraseña?» y las invitaciones de los instructores ([docs/despliegue.md](docs/despliegue.md#email-contraseñas-e-invitaciones)).
- [ ] Revisar la política de privacidad con un profesional ([docs/rgpd.md](docs/rgpd.md)).
