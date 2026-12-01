# Rendimiento (Lighthouse)

Medido el 15/10/2026 con Lighthouse 13.5 sobre el build de producción servido con compresión (equivalente a Netlify/Vercel). Perfil móvil = Moto G Power con 4G lento simulado.

| Página | Perfil | Rendimiento | Accesibilidad | Buenas prácticas | SEO | LCP | CLS |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Landing `/` | Móvil | **97** | **100** | **100** | **100** | 2,0 s | 0,016 |
| Landing `/` | Escritorio | **100** | **100** | **100** | **100** | 0,5 s | 0,021 |
| Ingresar `/ingresar` | Móvil | **97** | **100** | **100** | **100** | 2,3 s | 0,007 |
| Registro `/registro` | Móvil | **98** | **100** | **100** | **100** | 2,0 s | 0,002 |
| Privacidad `/privacidad` | Móvil | **97** | **100** | **100** | **100** | 2,0 s | 0,016 |

Objetivo del proyecto: 90+. Volvé a medir con el dominio real después de desplegar:

```bash
npx lighthouse https://tu-dominio.com --view                 # móvil
npx lighthouse https://tu-dominio.com --preset=desktop --view
```

## Qué lo hace rápido

- Sin imágenes pesadas en la landing: la ilustración del hero es un SVG inline (no genera descargas extra).
- Tipografía Barlow auto-alojada, solo subconjunto latino y 3 pesos, con `font-display: swap`.
- El área privada (panel, reproductor, cuenta) se carga bajo demanda; la landing no consulta la API si no hay sesión.
- Cero scripts de terceros.
- Archivos con hash en `/assets` cacheados por un año (`immutable`).
- Videos con `preload="metadata"` y miniaturas con `loading="lazy"`.
- Reserva de espacio en las cargas (sin saltos de diseño, CLS ≈ 0).

## Próximos pasos posibles

- Pre-renderizar la landing a HTML estático (SSG) para bajar el FCP en móvil de ~2 s a ~1 s.
- Poner un CDN delante del bucket de videos si el tráfico crece.
