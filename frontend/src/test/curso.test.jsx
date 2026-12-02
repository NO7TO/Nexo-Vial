import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';

vi.mock('../api/client.js', () => ({
  api: {
    me: vi.fn(),
    cursos: vi.fn(async () => ({ cursos: [] })),
    misCursos: vi.fn(),
    estadoCurso: vi.fn(),
    checkout: vi.fn(),
  },
}));
const { api } = await import('../api/client.js');
const { AuthProvider } = await import('../auth/AuthContext.jsx');
const { default: Curso } = await import('../pages/Curso.jsx');
const { default: MisCursos } = await import('../pages/MisCursos.jsx');

const CURSO = {
  id: 'c1',
  slug: 'manejo-preventivo',
  titulo: 'Capacitación en Manejo Preventivo',
  descripcion: 'Para instructores de escuelas de conducir.',
  gratis: false,
  precio: 2490,
  moneda: 'UYU',
  dias_acceso: 90,
  publicado: true,
  pagos_habilitados: true,
};

const modulo = (n, estado, extra = {}) => ({
  id: `m${n}`,
  orden: n,
  titulo: `Módulo de prueba ${n}`,
  seccion: '',
  duracion_segundos: 300,
  preguntas: 3,
  estado,
  ...extra,
});

function Ubicacion() {
  const { pathname, search } = useLocation();
  return <p data-testid="ubicacion">{pathname + search}</p>;
}

function renderEn(ruta) {
  return render(
    <MemoryRouter initialEntries={[ruta]}>
      <AuthProvider>
        <Routes>
          <Route path="/app" element={<MisCursos />} />
          <Route path="/app/cursos/:slug" element={<Curso />} />
        </Routes>
        <Ubicacion />
      </AuthProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('Curso (página del alumno)', () => {
  it('muestra el avance del curso, enlaza los módulos desbloqueados y bloquea los siguientes', async () => {
    api.estadoCurso.mockResolvedValueOnce({
      curso: CURSO,
      acceso: { tiene_acceso: true, motivo: 'acceso_activo', dias_restantes: 80, fecha_expiracion: '2027-02-20T12:00:00Z' },
      resumen: { total: 3, aprobados: 1, porcentaje: 33, completo: false, modulo_actual: 'm2' },
      modulos: [modulo(1, 'aprobado'), modulo(2, 'evaluacion'), modulo(3, 'bloqueado')],
    });
    renderEn('/app/cursos/manejo-preventivo');

    expect(await screen.findByRole('heading', { name: 'Capacitación en Manejo Preventivo' })).toBeInTheDocument();
    expect(api.estadoCurso).toHaveBeenCalledWith('manejo-preventivo', expect.anything());
    expect(screen.getByText('Para instructores de escuelas de conducir.')).toBeInTheDocument();
    expect(screen.getByText(/de 3 módulos aprobados/)).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Porcentaje del curso aprobado' })).toHaveAttribute('aria-valuenow', '33');
    expect(screen.getByRole('link', { name: /Continuar · Módulo 2/ })).toHaveAttribute('href', '/app/modulos/m2');

    expect(screen.getByRole('link', { name: /Módulo de prueba 1/ })).toHaveAttribute('href', '/app/modulos/m1');
    expect(screen.getByRole('link', { name: /Módulo de prueba 2/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Módulo de prueba 3/ })).not.toBeInTheDocument();
    expect(screen.getByText('Falta la evaluación')).toBeInTheDocument();
    expect(screen.getByText('Bloqueado')).toBeInTheDocument();
  });

  it('sin compra: muestra la tarjeta para comprar ese curso y ningún módulo es accesible', async () => {
    api.estadoCurso.mockResolvedValueOnce({
      curso: CURSO,
      acceso: { tiene_acceso: false, motivo: 'sin_compra', dias_restantes: 0, fecha_expiracion: null },
      resumen: { total: 2, aprobados: 0, porcentaje: 0, completo: false, modulo_actual: 'm1' },
      modulos: [modulo(1, 'bloqueado'), modulo(2, 'bloqueado')],
    });
    renderEn('/app/cursos/manejo-preventivo');
    expect(await screen.findByRole('heading', { name: 'Comprá el curso para empezar' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /Comprar con Mercado Pago/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Módulo de prueba/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Empezar/ })).not.toBeInTheDocument();
  });

  it('un curso que no existe muestra cómo volver a mis cursos', async () => {
    const error = Object.assign(new Error('No encontramos ese curso.'), { status: 404, code: 'curso_no_encontrado' });
    api.estadoCurso.mockRejectedValueOnce(error);
    renderEn('/app/cursos/no-existe');
    expect(await screen.findByText('No encontramos ese curso')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir a mis cursos' })).toHaveAttribute('href', '/app');
  });
});

describe('Mis cursos', () => {
  const item = (curso, acceso, resumen = {}) => ({
    curso: { ...CURSO, ...curso },
    acceso: { tiene_acceso: false, motivo: 'sin_compra', dias_restantes: 0, fecha_expiracion: null, ...acceso },
    resumen: { total: 4, aprobados: 0, porcentaje: 0, completo: false, modulo_actual: null, ...resumen },
  });

  it('con un solo curso va directo a ese curso (conservando la bienvenida)', async () => {
    api.misCursos.mockResolvedValueOnce({ cursos: [item({}, {})], cuenta: { rol: 'alumno', activo: true, staff: false } });
    api.estadoCurso.mockResolvedValueOnce({
      curso: CURSO,
      acceso: { tiene_acceso: false, motivo: 'sin_compra', dias_restantes: 0, fecha_expiracion: null },
      resumen: { total: 0, aprobados: 0, porcentaje: 0, completo: false, modulo_actual: null },
      modulos: [],
    });
    renderEn('/app?bienvenida=1');
    expect(await screen.findByRole('heading', { name: 'Capacitación en Manejo Preventivo' })).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/app/cursos/manejo-preventivo?bienvenida=1');
  });

  it('separa los cursos propios de los que todavía no compró', async () => {
    api.misCursos.mockResolvedValueOnce({
      cuenta: { rol: 'alumno', activo: true, staff: false },
      cursos: [
        item(
          {},
          { tiene_acceso: true, motivo: 'acceso_activo', dias_restantes: 3, fecha_expiracion: '2027-01-03T12:00:00Z' },
          { aprobados: 2, porcentaje: 50 },
        ),
        item({ id: 'c2', slug: 'defensivo', titulo: 'Manejo defensivo', precio: 1500 }, {}),
        item(
          { id: 'c3', slug: 'gratis', titulo: 'Introducción gratuita', gratis: true, precio: 0 },
          { tiene_acceso: true, motivo: 'curso_gratis' },
        ),
      ],
    });
    renderEn('/app');

    const propios = await screen.findByRole('region', { name: 'Tus cursos' });
    expect(propios).toHaveTextContent('Capacitación en Manejo Preventivo');
    expect(propios).toHaveTextContent('Vence en 3 días');
    expect(propios).toHaveTextContent('2 de 4 módulos aprobados');
    expect(screen.getByRole('link', { name: 'Continuar: Capacitación en Manejo Preventivo' })).toHaveAttribute(
      'href',
      '/app/cursos/manejo-preventivo',
    );

    const otros = screen.getByRole('region', { name: 'Más cursos' });
    expect(otros).toHaveTextContent('Manejo defensivo');
    expect(otros).toHaveTextContent(/1\.500/);
    expect(otros).toHaveTextContent('Introducción gratuita');
    expect(otros).toHaveTextContent('Gratis');
    expect(screen.getByRole('link', { name: 'Ver el curso: Manejo defensivo' })).toHaveAttribute('href', '/app/cursos/defensivo');
    expect(screen.getByRole('link', { name: 'Empezar: Introducción gratuita' })).toHaveAttribute('href', '/app/cursos/gratis');
  });
});
