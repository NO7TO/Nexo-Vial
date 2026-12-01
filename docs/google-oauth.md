# Login con Google (Passport.js + Google OAuth 2.0)

## 1. Crear el proyecto y las credenciales

1. Entrá a <https://console.cloud.google.com/> con la cuenta de Google de Nexo Vial y creá un proyecto (por ejemplo, `nexovial-web`).
2. Abrí **Google Auth Platform** (<https://console.developers.google.com/auth/overview>) y tocá **Comenzar**:
   - **Información de la app**: nombre `Nexo Vial` y email de asistencia.
   - **Público (Audience)**: **Externo**.
   - **Información de contacto**: tu email.
3. **Desarrollo de la marca (Branding)**:
   - Página principal: `https://tu-dominio.com`
   - Política de privacidad: `https://tu-dominio.com/privacidad`
   - Dominios autorizados: `tu-dominio.com`
   - El logo es opcional; si lo subís, Google puede pedir verificar la marca antes de mostrarlo.
4. **Acceso a los datos (Data access)**: agregá los alcances `openid`, `.../auth/userinfo.email` y `.../auth/userinfo.profile`. Son alcances básicos (no sensibles): no requieren la verificación de seguridad de Google.
5. **Clientes** → **Crear cliente** → tipo **Aplicación web**:
   - Nombre: `Nexo Vial web`
   - **URIs de redireccionamiento autorizados** (el flujo es del lado del servidor, no hacen falta "orígenes de JavaScript"):
     - Desarrollo: `http://localhost:5173/api/auth/google/callback`
     - Producción: `https://tu-dominio.com/api/auth/google/callback`
6. Copiá el **ID de cliente** y el **secreto**. El secreto se muestra completo **una sola vez**: guardalo en un gestor de contraseñas. Si lo perdés, rotalo desde el cliente.
7. **Público (Audience)** → **Publicar la app**. Mientras esté en modo "Prueba", solo pueden ingresar los usuarios de prueba que agregues ahí.

> Los cambios en la consola pueden tardar desde 5 minutos hasta algunas horas en aplicarse. Google elimina los clientes OAuth que pasan seis meses sin uso.

## 2. Configurar la API

En `backend/.env` (o en las variables de entorno de Render/Heroku):

```env
GOOGLE_CLIENT_ID=1234567890-abc.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=GOCSPX-...
GOOGLE_CALLBACK_URL=http://localhost:5173/api/auth/google/callback   # producción: https://tu-dominio.com/api/auth/google/callback
FRONTEND_URL=http://localhost:5173                                     # producción: https://tu-dominio.com
```

El `GOOGLE_CALLBACK_URL` tiene que coincidir **exactamente** con uno de los URIs autorizados (si no, Google responde `redirect_uri_mismatch`). Sin estas variables la app funciona igual con email y contraseña, y el botón de Google avisa que no está disponible.

## 3. Cómo funciona

```mermaid
sequenceDiagram
  actor U as Usuario
  participant W as Frontend
  participant A as API (Passport)
  participant G as Google
  U->>W: Clic en "Continuar con Google"
  W->>A: GET /api/auth/google
  A-->>U: 302 a accounts.google.com (state + code_challenge PKCE)<br/>+ cookie cifrada nexovial_oauth (10 min)
  U->>G: Elige la cuenta y acepta
  G-->>U: 302 a /api/auth/google/callback?code&state
  U->>A: GET /api/auth/google/callback
  A->>A: Verifica state con la cookie (anti-CSRF)
  A->>G: Canjea code + code_verifier por tokens y lee el perfil
  A->>A: Busca por google_id · vincula por email verificado · o crea el usuario (+90 días)
  A-->>U: Cookie de sesión httpOnly + 302 a /app
```

- **Sin sesiones en el servidor**: el `state` y el `code_verifier` viajan en una cookie cifrada (AES-256-GCM) de 10 minutos (`backend/src/auth/cookieStateStore.js`), así la API sigue siendo *stateless* y escala horizontalmente.
- **Vinculación de cuentas**: si alguien se registró con email y después entra con Google usando el mismo email **verificado por Google**, se vincula a la misma cuenta (no se reinician los 90 días). Si Google no verificó el email, no se vincula.
- **Errores**: si el usuario cancela o la solicitud vence, vuelve a `/ingresar` con un mensaje claro.
- Datos que se guardan de Google: identificador, nombre y email. Nada más.

## 4. El botón y las guías de marca de Google

`frontend/src/components/GoogleButton.jsx` sigue las [guías de marca de Google Identity](https://developers.google.com/identity/branding-guidelines):

- Texto aprobado: "Continuar con Google" (login) y "Registrarse con Google" (registro), localizados al español.
- Tema claro: fondo `#FFFFFF`, borde `#747775` de 1 px, texto `#1F1F1F`, tipografía **Google Sans Medium 14/20** (auto-alojada con `@fontsource/google-sans`).
- 12 px antes del logo, 10 px entre logo y texto, 12 px al final; estados *hover*/*focus* con la capa gris de Material.
- Logo "G" **oficial a color**, sin redibujar ni recolorear: ejecutá una vez `npm run brand:google --prefix frontend` (lo descarga de developers.google.com a `frontend/public/brand/google-g.png`) y subilo al repositorio.
