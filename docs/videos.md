# Videos con Bunny Stream

Los videos de los módulos se alojan en [Bunny Stream](https://bunny.net/stream/): Bunny los convierte a varias calidades, los entrega por su CDN y los reproduce en su propio reproductor (funciona en computadoras, tablets y celulares). La plataforma solo guarda qué video corresponde a cada módulo.

## 1. Crear la biblioteca

1. Creá una cuenta en <https://bunny.net> y entrá a **Stream → Add Video Library**.
2. Nombre: `Nexo Vial`. Regiones: elegí las más cercanas a tus alumnos (por ejemplo São Paulo y Nueva York para Uruguay).
3. Dentro de la biblioteca, en **API**, copiá:
   - **Video Library ID** → `BUNNY_LIBRARY_ID`
   - **API Key** (la de la biblioteca, no la de la cuenta) → `BUNNY_API_KEY`
   - **CDN Hostname** (por ejemplo `vz-12345678-abc.b-cdn.net`) → `BUNNY_CDN_HOSTNAME`, para las miniaturas
   - **Read-only API Key** → `BUNNY_WEBHOOK_SECRET`, para validar las notificaciones
4. En **Security**:
   - Activá **Embed view token authentication** y copiá la **Token authentication key** → `BUNNY_TOKEN_KEY`. Así los enlaces del reproductor vencen (como mucho a las 2 horas, o cuando vence el acceso del alumno) y no sirven si alguien los copia.
   - En **Allowed referrers** agregá tu dominio (por ejemplo `nexovial.com`), para que el reproductor solo funcione dentro de tu sitio. Si lo completás, en desarrollo local los videos de Bunny no se van a ver (los de ejemplo sí).
5. En **API → Webhook URL** poné `https://<tu-dominio>/api/webhooks/bunny`. Bunny avisa cuando un video termina de procesarse y el módulo se actualiza solo (si no, el panel también lo consulta cada 10 segundos).

Cargá esas cinco variables en el servidor (Hostinger: *Variables de entorno*) y volvé a desplegar. En **Panel → Resumen** la integración tiene que aparecer como «Configurado».

## 2. Subir los videos

Los módulos del curso ya están creados en borrador, con sus preguntas. Para cada uno:

1. **Panel → Módulos**, elegí el curso arriba y tocá **Editar** en el módulo.
2. **Video → Subir video** y elegí el archivo (MP4, MOV, MKV…). Se sube directo del navegador a Bunny, en partes: si se corta la conexión, sigue sola. No cierres la pestaña hasta que termine.
3. El estado pasa a **Procesando** y después a **Listo** (unos minutos, según la duración).
4. Revisá las preguntas y tocá **Publicar**.

¿Ya subiste todos los videos desde el panel de Bunny? Usá **Panel → Módulos → Asignar videos de Bunny** (con el curso elegido):

1. Lista todos los videos de la biblioteca y propone el módulo del curso para cada uno: por título (sin importar tildes ni el número inicial, por ejemplo «03 - Conductores.mp4» → «Conductores») o, si no, por número («12 …» → módulo 12). Los videos que ya están en un módulo de otro curso quedan donde están (salvo que los elijas a mano: en ese caso pasan a este curso).
2. Los que no coinciden con ningún módulo se crean como módulos nuevos, en borrador y sin preguntas (el título sale del nombre del video y se puede corregir ahí mismo).
3. Revisá la propuesta, tocá **Aplicar asignación** y después **Publicar los listos**. Los videos que Bunny sigue procesando quedan en borrador hasta que estén listos (después, **Publicar listos** desde la lista de módulos).

Para un solo módulo también está **Elegir de la biblioteca** dentro del editor del módulo.

Otras acciones del panel:

- **Reemplazar video**: si el módulo está publicado, pide confirmación y lo pasa a borrador hasta que el nuevo esté listo y lo vuelvas a publicar.
- **Quitar video**: deja el módulo sin video (y en borrador). El archivo no se borra de Bunny.
- **Vista previa**: abre el módulo como lo ve un alumno, aunque no esté publicado.
- **Mover a otro curso**: en el editor del módulo, sección **Curso**. Queda al final del curso elegido, con su video y sus preguntas; el curso de origen se renumera.

## 3. Cómo se controla que el alumno vea el video

- El reproductor de Bunny avisa a la página cuánto se reprodujo (protocolo *player.js*, por `postMessage`). La página informa el avance a la API cada 15 segundos de video, al pausar y al terminar.
- La API solo acepta que la posición avance al ritmo del tiempo real (hasta 2× más un margen), así que adelantar el video no sirve para saltear el módulo.
- Cuando se vio el 90 % (`VIDEO_MINIMO_VISTO`), se habilita la evaluación. Si el módulo no tiene preguntas, queda aprobado.
- El alumno puede volver a ver cualquier módulo aprobado mientras su acceso a ese curso esté vigente.

## Videos de ejemplo (desarrollo)

Sin Bunny configurado, `npm run seed` carga seis módulos de ejemplo con videos cortos guardados en `backend/media` (MP4 H.264 + WebM VP9) que sirve la propia API con enlaces temporales. Se regeneran con `npm run media:samples --prefix backend` (requiere ffmpeg). No hace falta subirlos a producción.

## Nota sobre la protección

Los enlaces firmados y la restricción por dominio evitan que los videos se compartan con un link, pero no son DRM: alguien con acceso vigente siempre podría grabar su pantalla. Si en algún momento hace falta más protección, Bunny ofrece DRM (MediaCage) como servicio adicional.
