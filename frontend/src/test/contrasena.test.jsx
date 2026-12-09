import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { SITE } from '../config/site.js';

vi.mock('../api/client.js', async (original) => {
  const { ApiError } = await original();
  return {
    ApiError,
    api: {
      me: vi.fn(),
      cursos: vi.fn(async () => ({ cursos: [] })),
      login: vi.fn(),
      olvide: vi.fn(),
      verificarEnlace: vi.fn(),
      restablecer: vi.fn(),
      cambiarContrasena: vi.fn(),
      misCursos: vi.fn(async () => ({ cursos: [] })),
      misPagos: vi.fn(async () => ({ pagos: [] })),
      panel: {
        alumno: vi.fn(),
        enlaceContrasena: vi.fn(),
        actualizarUsuario: vi.fn(),
        cuposInstructor: vi.fn(),
        eliminarUsuario: vi.fn(),
        usuarios: vi.fn(),
      },
    },
  };
});
const { api, ApiError } = await import('../api/client.js');
const { AuthProvider, useAuth } = await import('../auth/AuthContext.jsx');
const { RequireAuth } = await import('../auth/RequireAuth.jsx');
const { default: Login } = await import('../pages/Login.jsx');
const { default: Olvide } = await import('../pages/Olvide.jsx');
const { default: Restablecer } = await import('../pages/Restablecer.jsx');
const { default: Account } = await import('../pages/Account.jsx');
const { default: Alumno } = await import('../pages/panel/Alumno.jsx');
const { default: Usuarios } = await import('../pages/panel/Usuarios.jsx');

const TOKEN = 'a'.repeat(43);
const ANA = {
  id: 'u1',
  nombre: 'Ana Pérez',
  email: 'ana@example.com',
  rol: 'alumno',
  proveedores: ['local'],
  creado_en: '2026-10-01T12:00:00Z',
};

function Ubicacion() {
  const { pathname, search, hash, state } = useLocation();
  return (
    <>
      <p data-testid="ubicacion">{pathname + search + hash}</p>
      <p data-testid="estado">{JSON.stringify(state)}</p>
    </>
  );
}
function Sesion() {
  const { user } = useAuth();
  return <p data-testid="sesion">{user ? user.email : 'sin sesión'}</p>;
}

function renderEn(ruta, { estado } = {}) {
  return render(
    <MemoryRouter initialEntries={[estado ? { pathname: ruta, state: estado } : ruta]}>
      <AuthProvider>
        <Routes>
          <Route path="/ingresar" element={<Login />} />
          <Route path="/olvide" element={<Olvide />} />
          <Route path="/restablecer" element={<Restablecer />} />
          <Route path="/app" element={<p>Mis cursos</p>} />
          <Route
            path="/app/cuenta"
            element={
              <RequireAuth>
                <Account />
              </RequireAuth>
            }
          />
          <Route
            path="/panel/alumnos/:id"
            element={
              <RequireAuth>
                <Alumno />
              </RequireAuth>
            }
          />
          <Route path="/panel/usuarios" element={<Usuarios />} />
        </Routes>
        <Ubicacion />
        <Sesion />
      </AuthProvider>
    </MemoryRouter>,
  );
}

/** Con sesión abierta: el AuthProvider la pide a /auth/me al montar. */
function conSesion(user) {
  window.localStorage.setItem('nexovial:sesion', '1');
  api.me.mockResolvedValue({ user, cuenta: { rol: user.rol, activo: true } });
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe('¿Olvidaste tu contraseña?', () => {
  it('el login lleva a pedir el enlace con el email ya escrito, sin ponerlo en la URL', async () => {
    const user = userEvent.setup();
    renderEn('/ingresar');
    await user.type(screen.getByRole('textbox', { name: 'Email' }), 'ana@example.com');
    await user.click(screen.getByRole('link', { name: '¿Olvidaste tu contraseña?' }));

    expect(screen.getByTestId('ubicacion')).toHaveTextContent(/^\/olvide$/);
    expect(screen.getByRole('heading', { name: '¿Olvidaste tu contraseña?' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Email' })).toHaveValue('ana@example.com');
  });

  it('pide el enlace y responde lo mismo exista o no la cuenta', async () => {
    const user = userEvent.setup();
    api.olvide.mockResolvedValue({ ok: true, minutos: 60 });
    renderEn('/olvide');

    await user.click(screen.getByRole('button', { name: 'Enviarme el enlace' }));
    expect(screen.getByText('Ingresá tu email.')).toBeInTheDocument();
    expect(api.olvide).not.toHaveBeenCalled();

    await user.type(screen.getByRole('textbox', { name: 'Email' }), '  ana@example.com ');
    await user.click(screen.getByRole('button', { name: 'Enviarme el enlace' }));
    expect(api.olvide).toHaveBeenCalledWith('ana@example.com');
    expect(await screen.findByRole('heading', { name: 'Revisá tu email' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Si hay una cuenta de Nexo Vial con ana@example.com, en unos minutos te llega un email con el enlace. Vence en 1 hora',
    );
    expect(screen.getByText(/Revisá la carpeta de spam/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Probar con otro email' }));
    expect(screen.getByRole('textbox', { name: 'Email' }).value.trim()).toBe('ana@example.com');
  });

  it('si el servidor no puede mandar emails, ofrece escribirles', async () => {
    const user = userEvent.setup();
    api.olvide.mockRejectedValue(new ApiError(503, 'email_no_configurado', 'Por ahora no podemos enviar emails.'));
    renderEn('/olvide', { estado: { email: 'ana@example.com' } });
    await user.click(screen.getByRole('button', { name: 'Enviarme el enlace' }));

    const aviso = await screen.findByText('No podemos enviar el email en este momento');
    expect(aviso.closest('.alert')).toHaveTextContent(`Escribinos a ${SITE.contacto.email}`);
    expect(within(aviso.closest('.alert')).getByRole('link')).toHaveAttribute('href', expect.stringMatching(/^mailto:/));
  });
});

describe('Enlace para elegir una contraseña nueva', () => {
  it('saca el token de la URL, revisa el enlace, guarda la contraseña y deja la sesión abierta', async () => {
    const user = userEvent.setup();
    api.verificarEnlace.mockResolvedValue({ valido: true, email: ANA.email });
    api.restablecer.mockResolvedValue({ user: ANA, cuenta: { rol: 'alumno', activo: true } });
    renderEn(`/restablecer#token=${TOKEN}`);

    expect(await screen.findByText(ANA.email)).toBeInTheDocument();
    expect(api.verificarEnlace).toHaveBeenCalledWith(TOKEN, expect.anything());
    // El token ya no está en la barra de direcciones (ni en el historial).
    expect(screen.getByTestId('ubicacion')).toHaveTextContent(/^\/restablecer$/);

    await user.type(screen.getByLabelText('Contraseña nueva'), 'corta');
    await user.click(screen.getByRole('button', { name: 'Guardar e ingresar' }));
    expect(screen.getByText('La contraseña debe tener al menos 8 caracteres.')).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Contraseña nueva'));
    await user.type(screen.getByLabelText('Contraseña nueva'), 'clave-nueva-2026');
    await user.type(screen.getByLabelText('Repetí la contraseña nueva'), 'clave-nueva-2025');
    await user.click(screen.getByRole('button', { name: 'Guardar e ingresar' }));
    expect(screen.getByText('Las dos contraseñas no coinciden.')).toBeInTheDocument();
    expect(api.restablecer).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText('Repetí la contraseña nueva'));
    await user.type(screen.getByLabelText('Repetí la contraseña nueva'), 'clave-nueva-2026');
    await user.click(screen.getByRole('button', { name: 'Guardar e ingresar' }));
    expect(api.restablecer).toHaveBeenCalledWith({ token: TOKEN, password: 'clave-nueva-2026' });
    expect(await screen.findByRole('heading', { name: 'Listo, ya tenés tu contraseña nueva' })).toBeInTheDocument();
    expect(screen.getByTestId('sesion')).toHaveTextContent(ANA.email);
    expect(screen.getByText(/cerramos la sesión en los demás dispositivos/)).toBeInTheDocument();
    expect(window.sessionStorage.length).toBe(0);

    await user.click(screen.getByRole('link', { name: 'Ir a mis cursos' }));
    expect(screen.getByText('Mis cursos')).toBeInTheDocument();
  });

  it('si la página se recarga (ya sin el token en la URL), sigue funcionando', async () => {
    window.sessionStorage.setItem('nexovial:restablecer', TOKEN);
    api.verificarEnlace.mockResolvedValue({ valido: true, email: ANA.email });
    renderEn('/restablecer');
    expect(await screen.findByLabelText('Contraseña nueva')).toBeInTheDocument();
    expect(api.verificarEnlace).toHaveBeenCalledWith(TOKEN, expect.anything());
  });

  it('un enlace vencido o ya usado lleva a pedir otro', async () => {
    api.verificarEnlace.mockResolvedValue({ valido: false });
    renderEn(`/restablecer?token=${TOKEN}`);
    expect(await screen.findByRole('heading', { name: 'Este enlace ya no sirve' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pedir un enlace nuevo' })).toHaveAttribute('href', '/olvide');
    expect(screen.getByTestId('ubicacion')).toHaveTextContent(/^\/restablecer$/);
    expect(window.sessionStorage.length).toBe(0);
  });

  it('si el enlace vence mientras escribe la contraseña, también lo avisa', async () => {
    const user = userEvent.setup();
    api.verificarEnlace.mockResolvedValue({ valido: true, email: ANA.email });
    api.restablecer.mockRejectedValue(new ApiError(400, 'enlace_invalido', 'El enlace venció o ya se usó.'));
    renderEn(`/restablecer#token=${TOKEN}`);
    await user.type(await screen.findByLabelText('Contraseña nueva'), 'clave-nueva-2026');
    await user.type(screen.getByLabelText('Repetí la contraseña nueva'), 'clave-nueva-2026');
    await user.click(screen.getByRole('button', { name: 'Guardar e ingresar' }));
    expect(await screen.findByRole('heading', { name: 'Este enlace ya no sirve' })).toBeInTheDocument();
    expect(screen.getByTestId('sesion')).toHaveTextContent('sin sesión');
  });

  it('sin enlace explica de dónde sacarlo', async () => {
    renderEn('/restablecer');
    expect(screen.getByRole('heading', { name: 'Falta el enlace' })).toBeInTheDocument();
    expect(api.verificarEnlace).not.toHaveBeenCalled();
  });
});

describe('Mi cuenta: contraseña', () => {
  it('pide la contraseña actual para cambiarla', async () => {
    const user = userEvent.setup();
    conSesion(ANA);
    api.cambiarContrasena
      .mockRejectedValueOnce(
        new ApiError(400, 'contrasena_incorrecta', 'La contraseña actual no es correcta.', {
          actual: ['La contraseña actual no es correcta.'],
        }),
      )
      .mockResolvedValueOnce({ user: ANA, cuenta: {} });
    renderEn('/app/cuenta');

    const seccion = (await screen.findByRole('heading', { name: 'Contraseña' })).closest('section');
    const s = within(seccion);
    await user.click(s.getByRole('button', { name: 'Cambiar contraseña' }));
    expect(s.getByText('Ingresá tu contraseña actual.')).toBeInTheDocument();

    await user.type(s.getByLabelText('Contraseña actual'), 'la-vieja-mal');
    await user.type(s.getByLabelText('Contraseña nueva'), 'clave-nueva-2026');
    await user.type(s.getByLabelText('Repetí la contraseña nueva'), 'clave-nueva-2026');
    await user.click(s.getByRole('button', { name: 'Cambiar contraseña' }));
    expect(api.cambiarContrasena).toHaveBeenLastCalledWith({ actual: 'la-vieja-mal', nueva: 'clave-nueva-2026' });
    expect(await s.findByText('La contraseña actual no es correcta.')).toBeInTheDocument();

    await user.clear(s.getByLabelText('Contraseña actual'));
    await user.type(s.getByLabelText('Contraseña actual'), 'la-vieja-bien');
    await user.click(s.getByRole('button', { name: 'Cambiar contraseña' }));
    expect(await s.findByText(/Cambiamos tu contraseña/)).toBeInTheDocument();
    expect(s.getByLabelText('Contraseña nueva')).toHaveValue('');
    expect(s.getByRole('link', { name: 'Pedí un enlace por email' })).toHaveAttribute('href', '/olvide');
  });

  it('una cuenta de Google crea su contraseña sin pedir una actual', async () => {
    const user = userEvent.setup();
    const google = { ...ANA, proveedores: ['google'] };
    conSesion(google);
    api.cambiarContrasena.mockResolvedValue({ user: { ...google, proveedores: ['google', 'local'] }, cuenta: {} });
    renderEn('/app/cuenta');

    const seccion = (await screen.findByRole('heading', { name: 'Contraseña' })).closest('section');
    const s = within(seccion);
    expect(s.queryByLabelText('Contraseña actual')).not.toBeInTheDocument();
    await user.type(s.getByLabelText('Contraseña nueva'), 'clave-nueva-2026');
    await user.type(s.getByLabelText('Repetí la contraseña nueva'), 'clave-nueva-2026');
    await user.click(s.getByRole('button', { name: 'Crear contraseña' }));
    expect(api.cambiarContrasena).toHaveBeenCalledWith({ nueva: 'clave-nueva-2026' });
    expect(await s.findByText(/ahora también podés ingresar con tu email/)).toBeInTheDocument();
    // Ya tiene contraseña: la próxima vez se pide la actual.
    expect(s.getByLabelText('Contraseña actual')).toBeInTheDocument();
  });
});

describe('Panel: enlace para restablecer la contraseña de otra persona', () => {
  const ficha = (email_habilitado) => ({
    alumno: { ...ANA, id: 'u2', nombre: 'Lucía Fernández', email: 'lucia@example.com', activo: true, ultimo_login: null },
    email_habilitado,
    cursos: [],
  });

  it('genera el enlace para copiarlo y mandarlo por WhatsApp', async () => {
    const user = userEvent.setup();
    conSesion({ ...ANA, rol: 'admin' });
    api.panel.alumno.mockResolvedValue(ficha(false));
    const url = `https://nexovial.site/restablecer#token=${TOKEN}`;
    api.panel.enlaceContrasena.mockResolvedValue({ url, expira_en: '2026-12-02T15:00:00Z' });
    renderEn('/panel/alumnos/u2');

    const tarjeta = (await screen.findByRole('heading', { name: 'Contraseña' })).closest('.manage');
    const t = within(tarjeta);
    expect(t.queryByRole('button', { name: /Enviar enlace por email/ })).not.toBeInTheDocument();
    expect(t.getByText(/El envío por email no está configurado/)).toBeInTheDocument();

    await user.click(t.getByRole('button', { name: /Generar enlace/ }));
    expect(api.panel.enlaceContrasena).toHaveBeenCalledWith('u2', { enviar: false });
    expect(await t.findByRole('textbox', { name: 'Enlace para Lucía Fernández' })).toHaveValue(url);
    expect(t.getByText(/Mandáselo solo a esa persona, por WhatsApp o por email \(vence el /)).toBeInTheDocument();

    await user.click(t.getByRole('button', { name: /Copiar/ }));
    expect(await navigator.clipboard.readText()).toBe(url);
    expect(t.getByRole('button', { name: /Copiado/ })).toBeInTheDocument();
    expect(t.getByRole('button', { name: /Generar otro enlace/ })).toBeInTheDocument();
  });

  it('con el email configurado, se lo manda directamente', async () => {
    const user = userEvent.setup();
    conSesion({ ...ANA, rol: 'admin' });
    api.panel.alumno.mockResolvedValue(ficha(true));
    api.panel.enlaceContrasena.mockResolvedValue({ enviado: true, email: 'lucia@example.com', expira_en: '2026-12-02T15:00:00Z' });
    renderEn('/panel/alumnos/u2');

    const tarjeta = (await screen.findByRole('heading', { name: 'Contraseña' })).closest('.manage');
    await user.click(within(tarjeta).getByRole('button', { name: /Enviar enlace por email/ }));
    expect(api.panel.enlaceContrasena).toHaveBeenCalledWith('u2', { enviar: true });
    expect(await within(tarjeta).findByText(/Le mandamos el enlace a lucia@example\.com \(vence el /)).toBeInTheDocument();
  });

  it('un admin agrega cupos a un instructor (escuela) y ve a quién anotó', async () => {
    const user = userEvent.setup();
    conSesion({ ...ANA, rol: 'admin' });
    api.panel.alumno.mockResolvedValue({
      ...ficha(true),
      alumno: { ...ficha(true).alumno, rol: 'instructor', nombre: 'Escuela Rueda' },
      instructor: {
        alumnos: 3,
        cupos: [{ curso: { id: 'c1', titulo: 'Manejo Preventivo', publicado: true }, disponibles: 1, asignados: 3 }],
      },
    });
    api.panel.cuposInstructor.mockResolvedValue({ cupos: { disponibles: 11, asignados: 3 }, cambiados: 10 });
    renderEn('/panel/alumnos/u2');

    const tarjeta = (await screen.findByRole('heading', { name: 'Cupos para sus alumnos' })).closest('.manage');
    const t = within(tarjeta);
    expect(t.getByText('Anotó a 3 alumnos.', { exact: false })).toBeInTheDocument();
    expect(tarjeta).toHaveTextContent('1 disponible · 3 usados');
    await user.click(t.getByRole('button', { name: /Agregar cupos/ }));
    expect(api.panel.cuposInstructor).toHaveBeenCalledWith('u2', { curso: 'c1', accion: 'agregar', cantidad: 10 });
    expect(await t.findByText('Agregamos 10 cupos de «Manejo Preventivo».')).toBeInTheDocument();
    expect(tarjeta).toHaveTextContent('11 disponibles · 3 usados');
  });

  it('un editor no ve la gestión de la cuenta', async () => {
    conSesion({ ...ANA, rol: 'editor' });
    api.panel.alumno.mockResolvedValue(ficha(true));
    renderEn('/panel/alumnos/u2');
    expect(await screen.findByRole('heading', { level: 1, name: 'Lucía Fernández' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Contraseña' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Eliminar usuario' })).not.toBeInTheDocument();
  });

  it('un admin elimina una cuenta (con confirmación) y vuelve a la lista de usuarios', async () => {
    const user = userEvent.setup();
    conSesion({ ...ANA, rol: 'admin' });
    api.panel.alumno.mockResolvedValue({
      ...ficha(true),
      cursos: [
        {
          curso: { id: 'c1', titulo: 'Manejo Preventivo', gratis: false },
          acceso: { motivo: 'acceso_activo', tiene_acceso: true, fecha_expiracion: '2027-01-30T12:00:00Z', dias_restantes: 50 },
          modulos: [],
        },
      ],
    });
    api.panel.eliminarUsuario.mockResolvedValue(null);
    api.panel.usuarios.mockResolvedValue({ total: 1, pagina: 1, paginas: 1, usuarios: [{ ...ANA, rol: 'admin', activo: true }] });
    renderEn('/panel/alumnos/u2');

    const seccion = (await screen.findByRole('heading', { name: 'Eliminar usuario' })).closest('section');
    const s = within(seccion);
    expect(seccion).toHaveTextContent('Tiene acceso vigente a 1 curso: lo pierde, aunque lo haya pagado.');
    await user.click(s.getByRole('button', { name: /Eliminar usuario/ }));
    expect(s.getByText('¿Eliminar a Lucía Fernández (lucia@example.com)? Esta acción no se puede deshacer.')).toBeInTheDocument();
    expect(api.panel.eliminarUsuario).not.toHaveBeenCalled();
    await user.click(s.getByRole('button', { name: 'Sí, eliminar la cuenta' }));

    expect(api.panel.eliminarUsuario).toHaveBeenCalledWith('u2');
    expect(await screen.findByText('Eliminamos la cuenta de Lucía Fernández (lucia@example.com).')).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/panel/usuarios');
    // El aviso no queda en el historial (no reaparece al recargar).
    await waitFor(() => expect(screen.getByTestId('estado')).toHaveTextContent('null'));
    expect(screen.getByText('Eliminamos la cuenta de Lucía Fernández (lucia@example.com).')).toBeInTheDocument();
  });

  it('a un instructor le avisa que pierde los cupos sin usar; la cuenta propia no se elimina desde el panel', async () => {
    conSesion({ ...ANA, rol: 'admin' });
    api.panel.alumno.mockResolvedValue({
      ...ficha(true),
      alumno: { ...ficha(true).alumno, rol: 'instructor', nombre: 'Escuela Rueda' },
      instructor: {
        alumnos: 3,
        cupos: [{ curso: { id: 'c1', titulo: 'Manejo Preventivo', publicado: true }, disponibles: 2, asignados: 3 }],
      },
    });
    const { unmount } = renderEn('/panel/alumnos/u2');
    const seccion = (await screen.findByRole('heading', { name: 'Eliminar usuario' })).closest('section');
    expect(seccion).toHaveTextContent('Pierde los 2 cupos que no usó. Los alumnos que anotó conservan su acceso.');
    unmount();

    api.panel.alumno.mockResolvedValue({ ...ficha(true), alumno: { ...ANA, rol: 'admin', activo: true, ultimo_login: null } });
    renderEn('/panel/alumnos/u1');
    const propia = (await screen.findByRole('heading', { name: 'Eliminar usuario' })).closest('section');
    expect(propia).toHaveTextContent('Tu propia cuenta no se elimina desde acá: hacelo desde Mi cuenta.');
    expect(within(propia).queryByRole('button', { name: /Eliminar usuario/ })).not.toBeInTheDocument();
  });
});
