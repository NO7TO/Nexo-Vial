# Videos

## Formato compatible con todos los navegadores

Cada video se publica en dos versiones; el navegador elige la primera que puede reproducir:

| Archivo | Códecs | Lo reproducen |
| --- | --- | --- |
| `.mp4` (principal) | H.264 High 4.1 + AAC-LC, `yuv420p`, *faststart* | Chrome, Edge, Firefox, Safari (macOS, iPhone, iPad), Samsung Internet, Opera |
| `.webm` (alternativa) | VP9 + Opus | Navegadores sin H.264 (por ejemplo, algunas versiones de Chromium/Firefox en Linux) |

- *faststart* mueve los metadatos al principio del archivo: el video empieza a reproducirse sin descargarse entero.
- Las fuentes llevan el atributo `type` con los códecs (`video/mp4; codecs="avc1.640029, mp4a.40.2"`), así el navegador descarta al instante las que no soporta.
- El reproductor es el `<video>` nativo con `playsinline` (no abre pantalla completa forzada en iPhone) y `preload="metadata"`.
- La API sirve los archivos con soporte de **Range** (`206 Partial Content`): se puede adelantar y retroceder sin bajar todo.

## Agregar un video real

Necesitás [ffmpeg](https://ffmpeg.org/) en el PATH (Windows: `winget install Gyan.FFmpeg`).

```bash
cd backend
npm run media:add -- "C:\Videos\clase-manejo-preventivo.mov" --titulo "Manejo preventivo" --modulo "Módulo 2 · Manejo preventivo" --orden 2 --descripcion "..." --webm
npm run media:check     # verifica códecs, faststart y archivos
npm run seed            # carga el catálogo en la base
```

El script:
1. Convierte el original a MP4 H.264/AAC con *faststart* (máximo 1920 px de ancho) y, con `--webm`, genera la versión VP9/Opus.
2. Extrae la miniatura (`media/thumbs/<slug>.jpg`).
3. Mide la duración y agrega o actualiza la entrada en `media/catalog.json`.

Con `--restringido` el video queda solo para los usuarios a los que les des permiso.

Para reemplazar los videos de ejemplo: borrá sus entradas de `media/catalog.json` (y los archivos) y ejecutá `npm run seed -- --prune`, que despublica los videos que ya no están en el catálogo.

### Comando ffmpeg equivalente (manual)

```bash
ffmpeg -i original.mov -vf "scale='min(1920,iw)':-2" -c:v libx264 -preset slow -crf 23 -profile:v high -level:v 4.1 -pix_fmt yuv420p -g 60 -movflags +faststart -c:a aac -b:a 128k -ac 2 salida.mp4
ffmpeg -i original.mov -vf "scale='min(1920,iw)':-2" -c:v libvpx-vp9 -crf 34 -b:v 0 -row-mt 1 -c:a libopus -b:a 96k salida.webm
```

## `media/catalog.json`

```json
{
  "slug": "manejo-preventivo",
  "titulo": "Manejo preventivo: estrategias, conocimiento y actitud",
  "descripcion": "…",
  "modulo": "Módulo 2 · Manejo preventivo",
  "orden": 2,
  "duracion_segundos": 600,
  "miniatura": "manejo-preventivo.jpg",
  "fuentes": [
    { "archivo": "manejo-preventivo.mp4", "tipo": "video/mp4", "codecs": "avc1.640029, mp4a.40.2" },
    { "archivo": "manejo-preventivo.webm", "tipo": "video/webm", "codecs": "vp9, opus" }
  ],
  "acceso": "general",
  "publicado": true
}
```

`miniatura` también puede ser una URL absoluta (`https://…`).

## Producción: bucket S3 / Cloudflare R2

1. Subí `media/videos/*` al bucket con el prefijo `videos/` (ver [despliegue.md](despliegue.md#3-videos-en-cloudflare-r2-o-aws-s3)).
2. `STORAGE_DRIVER=s3` y las variables `S3_*`.
3. El bucket debe ser **privado**: la API entrega URLs prefirmadas que vencen a las 2 horas. No hace falta configurar CORS en el bucket para reproducir con `<video>`.
4. Agregá el origen del bucket en `VITE_MEDIA_ORIGINS` del frontend (Content-Security-Policy).

## Accesos especiales

```bash
npm run access:extend -- persona@empresa.com 90                         # renovar 90 días más
npm run access:grant  -- persona@empresa.com gestion-de-riesgos-viales  # habilitar un video restringido
npm run access:grant  -- persona@empresa.com gestion-de-riesgos-viales --dias 30   # por 30 días
npm run access:grant  -- persona@empresa.com gestion-de-riesgos-viales --quitar
```

## Nota sobre la protección

Los enlaces temporales impiden compartir una URL que funcione para siempre o mirar los videos sin cuenta vigente. Como en cualquier sitio de video sin DRM, alguien con acceso podría grabar la pantalla; si en el futuro hiciera falta, el siguiente paso sería HLS cifrado o un servicio con DRM (Mux, Cloudflare Stream, Bunny Stream).
