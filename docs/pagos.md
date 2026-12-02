# Pagos con Mercado Pago

Cada curso se vende por separado con **Checkout Pro** de Mercado Pago: el alumno toca «Comprar con Mercado Pago» en la página del curso, paga en la página de Mercado Pago (tarjeta de crédito o débito, dinero en cuenta, redes de cobranza) y vuelve al sitio con el acceso a **ese curso** habilitado. Es un **pago único**: no hay suscripción ni cobros automáticos. Comprar un curso no habilita los demás.

## 1. Crear la aplicación y las credenciales

1. Entrá a <https://www.mercadopago.com.uy/developers/panel/app> con la cuenta de Mercado Pago que va a cobrar y creá una aplicación:
   - Tipo de solución: **Pagos online** → **Checkout Pro**.
   - Nombre: `Nexo Vial`.
2. En **Credenciales de prueba** copiá el **Access Token** (empieza con `TEST-`) → `MP_ACCESS_TOKEN`. Con estas credenciales los pagos son de prueba: el panel muestra el aviso «modo de prueba».
3. En **Webhooks → Configurar notificaciones**:
   - URL (modo productivo y de prueba): `https://<tu-dominio>/api/webhooks/mercadopago`
   - Evento: **Pagos**.
   - Guardá y copiá la **clave secreta** → `MP_WEBHOOK_SECRET`. Con ella la API verifica que cada notificación venga de Mercado Pago.
4. Cargá las variables en el servidor y volvé a desplegar.

> El token es una contraseña: cargalo solo en las variables de entorno del servidor, nunca en el código ni en mensajes.

## 2. Precio y duración del acceso de cada curso

En **Panel → Cursos → Editar** (solo administradores), cada curso tiene su **precio**, su **moneda** (pesos uruguayos o dólares) y sus **días de acceso** (por defecto 90). Los cambios valen para las compras siguientes: no cambian los pagos ni los accesos que ya existen.

- **Curso gratuito**: marcá la casilla y se cursa con solo crear la cuenta, sin pago y sin vencimiento.
- **Sin precio** (0 y sin marcar «gratuito»): el curso no se puede comprar; los alumnos ven un botón para escribirles. Sirve mientras se define el precio.

## 3. Probar antes de vender

1. En el panel de Mercado Pago, **Cuentas de prueba**: creá un usuario *comprador*.
2. Con las credenciales `TEST-` cargadas, creá una cuenta de alumno en el sitio, entrá a un curso, tocá **Comprar** e ingresá a Mercado Pago con el comprador de prueba.
3. Pagá con una de las tarjetas de prueba de la documentación de Mercado Pago (Checkout Pro → Pruebas). El nombre del titular define el resultado: `APRO` aprueba, `OTHE` rechaza, `CONT` queda pendiente.
4. Al volver, la página **Pago** confirma con Mercado Pago y habilita el acceso a ese curso. En **Panel → Pagos** se ve el registro con su curso.

## 4. Pasar a producción

1. En la aplicación, **Credenciales de producción**: completá los datos del negocio que pide Mercado Pago y copiá el Access Token de producción (empieza con `APP_USR-`).
2. Reemplazá `MP_ACCESS_TOKEN` en el servidor y volvé a desplegar. El aviso de «modo de prueba» desaparece del panel.
3. Hacé una compra real de bajo monto para verificar (podés reembolsarla desde Mercado Pago).

## Cómo funciona

```mermaid
sequenceDiagram
  actor A as Alumno
  participant S as Sitio
  participant API as API
  participant MP as Mercado Pago
  A->>S: Comprar con Mercado Pago (en un curso)
  S->>API: POST /api/pagos/checkout { curso }
  API->>MP: Crea la preferencia (precio y moneda del curso, external_reference = id del pago)
  API-->>S: URL de pago
  S->>MP: Redirige
  A->>MP: Paga
  MP-->>API: Webhook (firmado) con el id del pago
  API->>MP: Consulta el pago y valida importe, moneda y referencia
  API->>API: Si está aprobado: suma los días de acceso a ese curso (una sola vez)
  MP-->>S: Vuelve a /app/pago
  S->>API: POST /api/pagos/confirmar (por si el webhook todavía no llegó)
  API-->>S: Estado del pago y del acceso
```

- **Idempotente**: el acceso se otorga una sola vez por pago, aunque lleguen varias notificaciones o el alumno recargue la página.
- **Renovación**: si compra el mismo curso antes de que venza, los días se suman a los que le quedan; si ya venció, cuentan desde el día del pago.
- **Reembolsos**: si el pago se reembolsa en Mercado Pago, se descuentan los días que había dado ese pago en ese curso.
- **Pagos pendientes** (efectivo en Abitab o Redpagos, transferencias): la página de vuelta muestra «en proceso» y revisa sola durante unos minutos. Cuando Mercado Pago lo aprueba, el webhook habilita el acceso.
- **Compras sin completar**: al tocar «Comprar» se registra la compra antes de ir a Mercado Pago. Si la persona nunca paga, en **Panel → Pagos** queda como «Sin completar»: no se cobró nada y no impide eliminar el curso (se borra con él).
- **Reembolsos y contracargos**: al recibir la notificación, se quitan los días que había dado ese pago.
- La API nunca recibe datos de tarjetas: todo eso queda en Mercado Pago.
- En el resumen de la tarjeta aparece `MP_STATEMENT_DESCRIPTOR` (por defecto `NEXOVIAL`).

## Compras de los instructores (escuelas)

Los instructores (cuentas con rol **Instructor**, que asigna un admin en **Panel → Usuarios**) compran accesos para sus alumnos desde **Mis alumnos**, con el mismo Checkout Pro y al mismo precio por alumno que tiene el curso:

- **Comprar cupos**: un paquete de accesos (1 a 200) para usar más adelante. Cuando Mercado Pago aprueba el pago, los cupos aparecen disponibles. No vencen.
- **Anotar alumnos**: carga nombre y email de cada uno (o pega una lista). Primero se usan los cupos disponibles; si faltan, paga en ese momento los que faltan y esos alumnos se anotan cuando el pago se aprueba (si paga en efectivo, cuando se acredita).
- Cada alumno anotado recibe los días de acceso del curso desde ese momento (si ya tenía acceso vigente, se suman). Si no tenía cuenta, se le crea y le llega una invitación para elegir su contraseña; si ya tenía, el curso aparece en su cuenta.
- **Reembolsos**: si se devuelve el pago, se anulan esos cupos y a los alumnos anotados con ellos se les descuentan los días.
- **Transferencias o cortesías**: en **Panel → Usuarios → (instructor) → Gestión → Cupos para sus alumnos**, el admin agrega cupos sin pago (o quita los que no se usaron).

En **Panel → Pagos** las compras de cupos se ven con su cantidad (por ejemplo «Curso · 5 accesos de 90 días»).

## Accesos sin pago

Para becas, cortesías o pagos por transferencia directa: **Panel → Alumnos → (alumno) → Gestión → Dar acceso** (solo administradores), indicando los días.
