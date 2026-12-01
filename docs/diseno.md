# Diseño

La identidad sale del material de **Nexo Vial** (logo y hoja de marca en `docs/marca/`). Todos los valores viven como variables CSS en `frontend/src/styles/base.css`.

## Marca

- **Logo**: la «N» formada por dos rutas que se unen (azul y verde agua) con la demarcación blanca, y el texto NEXO (azul) VIAL (verde agua). Versiones en `frontend/public/brand/`: horizontal a color, horizontal en blanco (pie y fondos oscuros) e isotipo solo (ícono de la app, cargas y favicon).
- **Concepto**: unión de experiencia y conocimiento, el camino como recorrido de formación. Eslogan: *Unimos experiencia, impulsamos el futuro vial*.
- **Tipografía**: Montserrat (400, 500, 600 y 700), auto-alojada.

## Colores

| Token | Valor | Uso |
| --- | --- | --- |
| `--navy` | `#012A67` | Títulos, pie, fondos oscuros |
| `--blue` | `#045FB1` | Botones principales y enlaces (contraste 6,4:1 con blanco) |
| `--teal` | `#01AAA5` | Acentos, progreso, «Publicar» (texto oscuro encima, nunca blanco) |
| `--teal-700` | `#00807C` | Textos en verde agua sobre blanco |
| `--sky-50` / `--mint-50` | `#EBF2F9` / `#E8F7F6` | Fondos suaves, opciones seleccionadas |
| `--gradient` | `#0F3F81 → #00879C → #02B5B9` | Degradé de marca |
| `--gradient-deep` | `#012A67 → #0F3F81 → #00748A` | Degradé para poner texto blanco encima (hero, tarjeta de compra) |
| `--green` / `--amber` / `--red` | `#0F7B5F` / `#9A5300` / `#B42318` | Aprobado / por vencer o en proceso / error o vencido |

Todos los pares de texto cumplen contraste WCAG AA.

## Componentes

- **Botones**: primario azul, oscuro, verde agua, contorno y fantasma; alto mínimo 46 px (táctil).
- **Fila de módulo**: número o estado (aprobado, actual, bloqueado), sección, título, duración y cantidad de preguntas.
- **Evaluación**: opciones numeradas y grandes (fáciles de tocar en el celular); las incorrectas se marcan en rojo y, al aprobar, la correcta en verde con su explicación.
- **Tarjeta de compra**: degradé de marca con precio y botón de Mercado Pago.
- **Panel**: menú lateral (arriba en el celular), filas de módulo con miniatura, estado del video y de la publicación, y barra fija para guardar cambios.

## Pantallas

| Landing (celular) | Panel · editor de preguntas |
| --- | --- |
| ![Landing en el celular](img/landing-movil.webp) | ![Editor de preguntas](img/panel-editor.webp) |

## Accesibilidad

Navegación por teclado con foco visible, enlace «Saltar al contenido», etiquetas y errores asociados a cada campo, resultados de la evaluación anunciados a lectores de pantalla (el foco pasa al resultado), barras de progreso con valores accesibles, `prefers-reduced-motion` y estructura de encabezados correcta.
