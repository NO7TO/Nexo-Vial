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
| `--teal-700` | `#007A76` | Textos en verde agua sobre blanco y fondos suaves |
| `--sky-50` / `--mint-50` | `#EBF2F9` / `#E8F7F6` | Fondos suaves, opciones seleccionadas |
| `--gradient` | `#0F3F81 → #00879C → #02B5B9` | Degradé de marca |
| `--gradient-deep` | `#012A67 → #0F3F81 → #00748A` | Degradé para poner texto blanco encima (hero, tarjeta de compra) |
| `--green` / `--amber` / `--red` | `#0F7B5F` / `#9A5300` / `#B42318` | Aprobado / por vencer o en proceso / error o vencido |

Todos los pares de texto cumplen contraste WCAG AA.

## Modo oscuro

Azul noche derivado del `#012A67` del logo, con el verde agua `#01AAA5` como acento. Por defecto sigue la configuración del celular o la computadora; el **interruptor arriba a la derecha** del encabezado (también en el celular, al lado del menú) lo cambia y la elección se recuerda en ese navegador. Si se elige lo mismo que tiene el sistema, deja de guardarse y vuelve a seguir al sistema.

| Rol | Claro | Oscuro |
| --- | --- | --- |
| Fondo de la página (`--bg`) | `#FFFFFF` | `#06152B` |
| Secciones alternas (`--bg-tint`) | `#F4F8FC` | `#0A1D39` |
| Tarjetas, paneles y campos (`--surface`) | `#FFFFFF` | `#0E2547` |
| Títulos (`--ink`) | `#012A67` | `#F1F6FC` |
| Texto (`--text`) / secundario (`--muted`) | `#24364F` / `#56677D` | `#CFDBEA` / `#97ABC6` |
| Enlaces (`--blue`) | `#045FB1` | `#6AB4FF` |
| Verde agua para textos (`--teal-700`) | `#007A76` | `#4AD6CD` |
| Botón principal (`--primary`, texto blanco) | `#045FB1` | `#0B6BC6` |
| Aprobado / por vencer / error (texto) | `#0F7B5F` / `#9A5300` / `#B42318` | `#5BD6A6` / `#F5B65B` / `#FF8F84` |

- Cómo funciona: `frontend/public/tema.js` (en el `<head>`, archivo aparte porque la Content-Security-Policy no permite scripts en línea) pone `data-tema="oscuro"` o `"claro"` en `<html>` antes de pintar, así no hay destello. Los colores oscuros están en `base.css`, bajo `:root[data-tema='oscuro']`.
- Lo que va sobre colores de marca fijos (portada, tarjeta de compra, pie, botones verde agua y blancos sobre el degradé) se ve igual en los dos temas.
- El encabezado usa el logo con «NEXO» en blanco; el botón de Google pasa a su versión oscura oficial.
- Para un componente nuevo, usá los roles (`--surface`, `--ink`, `--text`, `--muted`, `--line`…) en lugar de colores fijos y queda listo para los dos temas.
- Revisado con axe-core: todas las pantallas (sitio, curso, evaluación, cuenta y panel) cumplen contraste AA en los dos temas.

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
