import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';

vi.mock('../lib/navegar.js', () => ({ irA: vi.fn() }));
vi.mock('../api/client.js', async (original) => {
  const { ApiError } = await original();
  return {
    ApiError,
    api: {
      me: vi.fn(),
      cursos: vi.fn(async () => ({ cursos: [] })),
      login: vi.fn(),
      verificarEnlace: vi.fn(),
      restablecer: vi.fn(),
      confirmarPago: vi.fn(),
      instructor: {
        resumen: vi.fn(),
        inscribir: vi.fn(),
        comprarCupos: vi.fn(),
        reintentarPago: vi.fn(),
        alumno: vi.fn(),
        invitacion: vi.fn(),
        corregirAlumno: vi.fn(),
      },
    },
  };
});
const { api } = await import('../api/client.js');
const { irA } = await import('../lib/navegar.js');
const { AuthProvider } = await import('../auth/AuthContext.jsx');
const { SiteHeader } = await import('../components/SiteHeader.jsx');
const { default: Login } = await import('../pages/Login.jsx');
const { default: Restablecer } = await import('../pages/Restablecer.jsx');
const { default: Pago } = await import('../pages/Pago.jsx');
const { default: MisAlumnos } = await import('../pages/instructor/MisAlumnos.jsx');
const { default: Anotar, leerLista } = await import('../pages/instructor/Anotar.jsx');
const { default: ComprarCupos } = await import('../pages/instructor/ComprarCupos.jsx');
const { default: AlumnoInstructor } = await import('../pages/instructor/Alumno.jsx');

const ESCUELA = { id: 'i1', nombre: 'Escuela Rueda', email: 'escuela@example.com', rol: 'instructor', proveedores: ['local'] };
const CURSO = {
  id: 'c1',
  slug: 'manejo',
  titulo: 'Manejo Preventivo',
  gratis: false,
  precio: 2490,
  moneda: 'UYU',
  dias_acceso: 90,
  se_puede_comprar: true,
  cupos_disponibles: 2,
  cupos_asignados: 1,
};
const LUZ = {
  id: 'a1',
  nombre: 'Luz Martínez',
  email: 'luz@example.com',
  pendiente_activacion: false,
  activo: true,
  ultimo_login: '2026-11-30T12:00:00Z',
  cursos: [
    {
      id: 'c1',
      slug: 'manejo',
      titulo: 'Manejo Preventivo',
      acceso: { tiene_acceso: true, motivo: 'acceso_activo', dias_restantes: 80, fecha_expiracion: '2027-02-20T12:00:00Z' },
      aprobados: 3,
      total: 6,
    },
  ],
};
const resumen = (data = {}) => ({
  cursos: [CURSO],
  alumnos: [LUZ],
  pagos_en_curso: [],
  pagos_habilitados: true,
  email_habilitado: true,
  ...data,
});

function Ubicacion() {
  const { pathname, search } = useLocation();
  return <p data-testid="ubicacion">{pathname + search}</p>;
}

function renderEn(ruta, { estado } = {}) {
  return render(
    <MemoryRouter
      initialEntries={[
        estado ? { pathname: ruta.split('?')[0], search: ruta.includes('?') ? `?${ruta.split('?')[1]}` : '', state: estado } : ruta,
      ]}
    >
      <AuthProvider>
        <SiteHeader />
        <Routes>
          <Route path="/ingresar" element={<Login />} />
          <Route path="/activar" element={<Restablecer activar />} />
          <Route path="/app" element={<p>Mis cursos</p>} />
          <Route path="/app/pago" element={<Pago />} />
          <Route path="/instructor" element={<MisAlumnos />} />
          <Route path="/instructor/anotar" element={<Anotar />} />
          <Route path="/instructor/cupos" element={<ComprarCupos />} />
          <Route path="/instructor/alumnos/:id" element={<AlumnoInstructor />} />
        </Routes>
        <Ubicacion />
      </AuthProvider>
    </MemoryRouter>,
  );
}

function conSesion(user) {
  window.localStorage.setItem('nexovial:sesion', '1');
  api.me.mockResolvedValue({ user, cuenta: { rol: user.rol, activo: true } });
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe('Ingreso de un instructor', () => {
  it('después del login va a «Mis alumnos», que aparece en el menú', async () => {
    const user = userEvent.setup();
    api.login.mockResolvedValue({ user: ESCUELA, cuenta: { rol: 'instructor', activo: true } });
    api.instructor.resumen.mockResolvedValue(resumen());
    renderEn('/ingresar');
    await user.type(screen.getByRole('textbox', { name: 'Email' }), ESCUELA.email);
    await user.type(screen.getByLabelText('Contraseña'), 'secreta123');
    await user.click(screen.getByRole('button', { name: 'Ingresar' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Mis alumnos' })).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent(/^\/instructor$/);
    expect(screen.getByRole('link', { name: 'Mis alumnos' })).toHaveAttribute('href', '/instructor');
  });
});

describe('Mis alumnos', () => {
  it('muestra los cupos de cada curso y a los alumnos con su avance', async () => {
    const user = userEvent.setup();
    conSesion(ESCUELA);
    const pendiente = {
      ...LUZ,
      id: 'a2',
      nombre: 'Tomás Pérez',
      email: 'tomas@example.com',
      pendiente_activacion: true,
      ultimo_login: null,
    };
    api.instructor.resumen.mockResolvedValue(
      resumen({
        alumnos: [LUZ, pendiente, ...[3, 4, 5, 6].map((n) => ({ ...LUZ, id: `a${n}`, nombre: `Alumno ${n}`, email: `a${n}@example.com` }))],
        pagos_en_curso: [
          {
            id: 'p1',
            curso: 'Manejo Preventivo',
            cantidad: 2,
            alumnos: ['Ana', 'Juan'],
            estado: 'en_proceso',
            creado_en: '2026-12-01T10:00:00Z',
          },
        ],
      }),
    );
    renderEn('/instructor');

    const cupos = (await screen.findByRole('heading', { name: 'Manejo Preventivo', level: 3 })).closest('li');
    expect(cupos).toHaveTextContent('2 cupos disponibles');
    expect(cupos).toHaveTextContent('1 usado · $ 2.490 por alumno · 90 días de acceso');
    expect(within(cupos).getByRole('link', { name: 'Anotar alumnos en «Manejo Preventivo»' })).toHaveAttribute(
      'href',
      '/instructor/anotar?curso=manejo',
    );
    expect(screen.getByText(/Pagos en proceso/)).toBeInTheDocument();
    expect(screen.getByText(/2 accesos para Ana, Juan/)).toBeInTheDocument();

    const tabla = screen.getByRole('table');
    expect(within(tabla).getByRole('link', { name: 'Luz Martínez' })).toHaveAttribute('href', '/instructor/alumnos/a1');
    expect(within(tabla).getByRole('progressbar', { name: 'Avance de Luz Martínez en «Manejo Preventivo»' })).toHaveAttribute(
      'aria-valuenow',
      '50',
    );
    expect(within(tabla).getByText('Invitación pendiente')).toBeInTheDocument();

    await user.type(screen.getByRole('searchbox', { name: 'Buscar alumno' }), 'tomás');
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(2);
  });

  it('sin alumnos invita a anotar al primero', async () => {
    conSesion(ESCUELA);
    api.instructor.resumen.mockResolvedValue(resumen({ alumnos: [] }));
    renderEn('/instructor');
    expect(await screen.findByRole('link', { name: /Anotar al primero/ })).toHaveAttribute('href', '/instructor/anotar');
  });
});

describe('Anotar alumnos', () => {
  it('separa una lista pegada en nombres y emails', () => {
    const { filas, sinEmail } = leerLista('Ana Pérez, ANA@example.com\n\njuan@example.com - Juan Gómez\n<Lía> lia@example.com\nSin email');
    expect(filas).toEqual([
      { nombre: 'Ana Pérez', email: 'ana@example.com' },
      { nombre: 'Juan Gómez', email: 'juan@example.com' },
      { nombre: 'Lía', email: 'lia@example.com' },
    ]);
    expect(sinEmail).toEqual(['Sin email']);
  });

  it('con cupos suficientes anota sin pagar y muestra el resultado', async () => {
    const user = userEvent.setup();
    conSesion(ESCUELA);
    api.instructor.resumen.mockResolvedValue(resumen());
    api.instructor.inscribir.mockResolvedValue({
      inscriptos: [
        { id: 'n1', nombre: 'Ana Pérez', email: 'ana@example.com', pendiente_activacion: true },
        { id: 'a1', nombre: 'Luz Martínez', email: 'luz@example.com', pendiente_activacion: false },
      ],
      pendientes: [],
      pago: null,
      error_pago: null,
      pagos_habilitados: true,
    });
    renderEn('/instructor/anotar?curso=manejo');

    const uno = await screen.findByRole('group', { name: 'Alumno 1' });
    await user.type(within(uno).getByRole('textbox', { name: 'Nombre y apellido' }), 'Ana Pérez');
    await user.type(within(uno).getByRole('textbox', { name: 'Email' }), 'ANA@example.com');
    await user.click(screen.getByRole('button', { name: /Agregar otro alumno/ }));
    const dos = screen.getByRole('group', { name: 'Alumno 2' });
    await user.type(within(dos).getByRole('textbox', { name: 'Nombre y apellido' }), 'Luz Martínez');
    await user.type(within(dos).getByRole('textbox', { name: 'Email' }), 'luz@example.com');
    // Luz ya está anotada en el curso: se le suman días.
    expect(within(dos).getByText(/Ya está anotado en este curso: se le suman 90 días/)).toBeInTheDocument();
    expect(screen.getByText('Anotás a 2 alumnos y usás 2 cupos disponibles.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Anotar 2 alumnos' }));
    expect(api.instructor.inscribir).toHaveBeenCalledWith({
      curso: 'manejo',
      alumnos: [
        { nombre: 'Ana Pérez', email: 'ana@example.com' },
        { nombre: 'Luz Martínez', email: 'luz@example.com' },
      ],
    });
    expect(await screen.findByText('Anotaste a 2 alumnos en «Manejo Preventivo»')).toBeInTheDocument();
    expect(screen.getByText(/Ana Pérez \(ana@example\.com\) · cuenta nueva/)).toBeInTheDocument();
    expect(irA).not.toHaveBeenCalled();
  });

  it('si faltan cupos muestra el total y va a pagar a Mercado Pago', async () => {
    const user = userEvent.setup();
    conSesion(ESCUELA);
    api.instructor.resumen.mockResolvedValue(resumen({ cursos: [{ ...CURSO, cupos_disponibles: 1 }], alumnos: [] }));
    api.instructor.inscribir.mockResolvedValue({
      inscriptos: [{ id: 'n1', nombre: 'Ana', email: 'ana@example.com', pendiente_activacion: true }],
      pendientes: [
        { nombre: 'Beto', email: 'beto@example.com' },
        { nombre: 'Caro', email: 'caro@example.com' },
      ],
      pago: { pago_id: 'p9', url: 'https://mp.example/pagar' },
      error_pago: null,
      pagos_habilitados: true,
    });
    renderEn('/instructor/anotar?curso=manejo');

    await user.click(await screen.findByRole('button', { name: /Pegar una lista/ }));
    await user.type(
      screen.getByRole('textbox', { name: /Pegá la lista/ }),
      'Ana, ana@example.com{enter}Beto beto@example.com{enter}Caro caro@example.com',
    );
    await user.click(screen.getByRole('button', { name: 'Agregar a la lista' }));
    expect(screen.getByText('Agregamos 3 alumnos.')).toBeInTheDocument();
    expect(screen.getAllByRole('group')).toHaveLength(3);
    expect(screen.getByText(/A pagar: 2 accesos × \$ 2\.490 = \$ 4\.980/)).toBeInTheDocument();

    // El importe lleva un espacio duro entre el signo y el número (formato de moneda).
    await user.click(screen.getByRole('button', { name: /^Anotar y pagar \$\s4\.980$/ }));
    expect(irA).toHaveBeenCalledWith('https://mp.example/pagar');
  });

  it('valida nombres, emails y repetidos antes de enviar', async () => {
    const user = userEvent.setup();
    conSesion(ESCUELA);
    api.instructor.resumen.mockResolvedValue(resumen());
    renderEn('/instructor/anotar?curso=manejo');
    const uno = await screen.findByRole('group', { name: 'Alumno 1' });
    await user.type(within(uno).getByRole('textbox', { name: 'Nombre y apellido' }), 'A');
    await user.type(within(uno).getByRole('textbox', { name: 'Email' }), 'no-es-email');
    await user.click(screen.getByRole('button', { name: /Anotar alumno/ }));
    expect(within(uno).getByText('Ingresá el nombre.')).toBeInTheDocument();
    expect(within(uno).getByText('Ingresá un email válido.')).toBeInTheDocument();
    expect(api.instructor.inscribir).not.toHaveBeenCalled();
  });
});

describe('Comprar cupos', () => {
  it('calcula el total y va a Mercado Pago', async () => {
    const user = userEvent.setup();
    conSesion(ESCUELA);
    api.instructor.resumen.mockResolvedValue(resumen());
    api.instructor.comprarCupos.mockResolvedValue({ pago_id: 'p1', url: 'https://mp.example/cupos' });
    renderEn('/instructor/cupos?curso=manejo');
    const cantidad = await screen.findByRole('spinbutton', { name: 'Cantidad de cupos' });
    await user.clear(cantidad);
    await user.type(cantidad, '5');
    expect(screen.getByText('Total: $ 12.450')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Comprar con Mercado Pago/ }));
    expect(api.instructor.comprarCupos).toHaveBeenCalledWith({ curso: 'manejo', cantidad: 5 });
    expect(irA).toHaveBeenCalledWith('https://mp.example/cupos');
  });
});

describe('Ficha del alumno (instructor)', () => {
  const ficha = (alumno = {}) => ({
    alumno: {
      id: 'a2',
      nombre: 'Tomás Pérez',
      email: 'tomas@exmaple.com',
      pendiente_activacion: true,
      activo: true,
      ultimo_login: null,
      ...alumno,
    },
    email_habilitado: true,
    cursos: [
      {
        curso: { id: 'c1', slug: 'manejo', titulo: 'Manejo Preventivo' },
        acceso: { tiene_acceso: true, motivo: 'acceso_activo', dias_restantes: 5, fecha_expiracion: '2026-12-07T12:00:00Z' },
        resumen: { aprobados: 1, total: 2, porcentaje: 50 },
        modulos: [
          {
            id: 'm1',
            orden: 1,
            titulo: 'Introducción',
            estado: 'aprobado',
            progreso: {
              aprobado_en: '2026-11-30T12:00:00Z',
              ultimo_intento: { fecha: '2026-11-30T12:00:00Z', aciertos: 4, total: 5, aprobado: true },
            },
          },
          { id: 'm2', orden: 2, titulo: 'Luces', estado: 'disponible', progreso: { ultimo_intento: null } },
        ],
      },
    ],
  });

  it('copia el enlace de invitación y corrige un email mal escrito', async () => {
    const user = userEvent.setup();
    conSesion(ESCUELA);
    api.instructor.alumno.mockResolvedValue(ficha());
    api.instructor.invitacion.mockResolvedValue({ url: 'https://nexovial.site/activar#token=abc', expira_en: '2026-12-09T12:00:00Z' });
    api.instructor.corregirAlumno.mockResolvedValue({ alumno: { ...ficha().alumno, email: 'tomas@example.com' }, email_enviado: true });
    renderEn('/instructor/alumnos/a2');

    expect(await screen.findByRole('heading', { level: 1, name: 'Tomás Pérez' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Invitación pendiente' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Copiar enlace de invitación/ }));
    expect(api.instructor.invitacion).toHaveBeenCalledWith('a2', { enviar: false });
    expect(await screen.findByRole('textbox', { name: 'Invitación para Tomás Pérez' })).toHaveValue(
      'https://nexovial.site/activar#token=abc',
    );
    await user.click(screen.getByRole('button', { name: /^Copiar$/ }));
    expect(await navigator.clipboard.readText()).toBe('https://nexovial.site/activar#token=abc');

    await user.click(screen.getByRole('button', { name: /Corregir nombre o email/ }));
    const email = screen.getByRole('textbox', { name: 'Email' });
    await user.clear(email);
    await user.type(email, 'tomas@example.com');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(api.instructor.corregirAlumno).toHaveBeenCalledWith('a2', { nombre: 'Tomás Pérez', email: 'tomas@example.com' });
    expect(await screen.findByText('Guardamos los cambios y le mandamos la invitación a tomas@example.com.')).toBeInTheDocument();
    expect(screen.getByText('tomas@example.com', { selector: 'p' })).toBeInTheDocument();
  });

  it('muestra el avance por módulo y ofrece renovar un acceso que vence pronto', async () => {
    conSesion(ESCUELA);
    api.instructor.alumno.mockResolvedValue(ficha({ pendiente_activacion: false, ultimo_login: '2026-11-30T12:00:00Z' }));
    renderEn('/instructor/alumnos/a2');
    expect(await screen.findByRole('heading', { level: 2, name: 'Manejo Preventivo' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Invitación pendiente' })).not.toBeInTheDocument();
    expect(screen.getByText('Vence en 5 días')).toBeInTheDocument();
    expect(screen.getByText('1 de 2 módulos aprobados')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Renovar su acceso/ })).toHaveAttribute('href', '/instructor/anotar?curso=manejo');
    expect(screen.getByText('4/5 · aprobó')).toBeInTheDocument();
  });
});

describe('Activar la cuenta (invitación)', () => {
  it('confirma el nombre, pide aceptar la política y deja la sesión abierta', async () => {
    const user = userEvent.setup();
    api.verificarEnlace.mockResolvedValue({
      valido: true,
      email: 'tomas@example.com',
      nombre: 'Tomás Pérez',
      activacion: true,
      requiere_privacidad: true,
      instructor: 'Escuela Rueda',
    });
    api.restablecer.mockResolvedValue({
      user: { id: 'a2', nombre: 'Tomás Pérez Gómez', email: 'tomas@example.com', rol: 'alumno' },
      cuenta: {},
    });
    renderEn(`/activar#token=${'t'.repeat(43)}`);

    expect(await screen.findByRole('heading', { name: 'Activá tu cuenta' })).toBeInTheDocument();
    expect(screen.getByText(/Escuela Rueda te anotó en Nexo Vial/)).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent(/^\/activar$/);
    const nombre = screen.getByRole('textbox', { name: 'Nombre y apellido' });
    expect(nombre).toHaveValue('Tomás Pérez');
    await user.type(nombre, ' Gómez');
    await user.type(screen.getByLabelText('Contraseña'), 'clave-nueva-2026');
    await user.type(screen.getByLabelText('Repetí la contraseña'), 'clave-nueva-2026');
    await user.click(screen.getByRole('button', { name: 'Activar mi cuenta' }));
    expect(screen.getByText('Para seguir tenés que aceptar la Política de privacidad.')).toBeInTheDocument();
    expect(api.restablecer).not.toHaveBeenCalled();

    await user.click(screen.getByRole('checkbox', { name: /Leí y acepto/ }));
    await user.click(screen.getByRole('button', { name: 'Activar mi cuenta' }));
    expect(api.restablecer).toHaveBeenCalledWith({
      token: 't'.repeat(43),
      password: 'clave-nueva-2026',
      nombre: 'Tomás Pérez Gómez',
      acepta_privacidad: true,
    });
    expect(await screen.findByRole('heading', { name: '¡Listo! Tu cuenta está activa' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir a mis cursos' })).toHaveAttribute('href', '/app');
  });
});

describe('Vuelta de Mercado Pago (compra de un instructor)', () => {
  it('pago aprobado con alumnos anotados', async () => {
    conSesion(ESCUELA);
    api.confirmarPago.mockResolvedValue({
      pago: {
        id: 'p9',
        tipo: 'cupos',
        cantidad: 2,
        estado: 'aprobado',
        monto: 4980,
        moneda: 'UYU',
        alumnos: [{ nombre: 'Beto' }, { nombre: 'Caro' }],
      },
      curso: { id: 'c1', slug: 'manejo', titulo: 'Manejo Preventivo' },
      acceso: null,
      cupos: { disponibles: 0, asignados: 3, email_habilitado: true },
    });
    renderEn('/app/pago?pago=p9&payment_id=123&status=approved');
    expect(await screen.findByRole('heading', { name: '¡Pago aprobado!' })).toBeInTheDocument();
    expect(screen.getByText(/Ya quedaron anotados en «Manejo Preventivo»: Beto y Caro/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Ir a mis alumnos/ })).toHaveAttribute('href', '/instructor');
  });

  it('pago rechazado: se reintenta con los mismos alumnos', async () => {
    const user = userEvent.setup();
    conSesion(ESCUELA);
    api.confirmarPago.mockResolvedValue({
      pago: { id: 'p9', tipo: 'cupos', cantidad: 1, estado: 'rechazado', monto: 2490, moneda: 'UYU', alumnos: [{ nombre: 'Beto' }] },
      curso: { id: 'c1', slug: 'manejo', titulo: 'Manejo Preventivo' },
      acceso: null,
      cupos: { disponibles: 0, asignados: 0, email_habilitado: true },
    });
    api.instructor.reintentarPago.mockResolvedValue({ pago_id: 'p10', url: 'https://mp.example/otra-vez' });
    renderEn('/app/pago?pago=p9&payment_id=123&status=rejected');
    expect(await screen.findByText(/Beto todavía no está anotado/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Probar con otro medio de pago/ }));
    expect(api.instructor.reintentarPago).toHaveBeenCalledWith('p9');
    expect(irA).toHaveBeenCalledWith('https://mp.example/otra-vez');
  });
});
