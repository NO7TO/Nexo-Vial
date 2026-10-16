# Diseño

El diseño se trabajó directamente en código (sin archivo de Figma/Adobe XD), priorizando la funcionalidad y la facilidad de uso. Todos los valores viven como variables CSS en `frontend/src/styles/base.css`, así se pueden llevar a Figma como estilos si hace falta.

## Concepto

Señalización vial: **azul asfalto** de fondo, **amarillo de señal preventiva** para las acciones y **blanco de demarcación** para los textos. La tipografía **Barlow** está inspirada en la cartelería de rutas. El emblema es una señal romboidal con una ruta en perspectiva; los números del método usan la misma forma.

## Tokens

| Token | Valor | Uso |
| --- | --- | --- |
| `--navy-900` | `#0d1b2a` | Fondos oscuros, encabezado, texto sobre amarillo |
| `--navy-800` / `--navy-700` | `#13263b` / `#1b3350` | Tarjetas sobre fondo oscuro |
| `--yellow` | `#ffc531` | Botones principales, acentos |
| `--ink` / `--text` / `--muted` | `#0f1c2b` / `#2a3a4d` / `#536477` | Títulos, texto, texto secundario |
| `--bg-tint` | `#f3f5f7` | Secciones alternas, panel |
| `--green` / `--amber` / `--red` | `#0f7b5f` / `#a35a00` / `#b42318` | Acceso activo / por vencer / vencido |

Todos los pares de color de texto cumplen contraste WCAG AA (Lighthouse Accesibilidad 100).

## Componentes

- **Botones**: primario amarillo, oscuro, contorno y fantasma (sobre fondo oscuro); alto mínimo 46 px (táctil).
- **Alertas de acceso**: verde (activo), ámbar (vence en 7 días o menos), rojo (vencido/desactivado), con acción para pedir la renovación.
- **Tarjeta de video**: miniatura 16:9, duración, módulo, título y descripción de dos líneas.
- **Botón de Google**: según las guías de marca de Google (ver [google-oauth.md](google-oauth.md#4-el-botón-y-las-guías-de-marca-de-google)).

## Pantallas

| Landing (móvil) | Registro | Acceso vencido |
| --- | --- | --- |
| ![Landing móvil](img/landing-movil.webp) | ![Registro](img/registro.webp) | ![Acceso vencido](img/acceso-vencido.webp) |

## Accesibilidad

Navegación por teclado con foco visible, enlace "Saltar al contenido", etiquetas y errores asociados a cada campo, mensajes anunciados a lectores de pantalla, `prefers-reduced-motion`, textos alternativos y estructura de encabezados correcta.
