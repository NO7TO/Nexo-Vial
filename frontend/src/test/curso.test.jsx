import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

vi.mock('../api/client.js', () => ({
  api: {
    me: vi.fn(),
    curso: vi.fn(async () => ({
      curso: { titulo: 'Capacitación a instructores', precio: 2490, moneda: 'UYU', dias_acceso: 90, pagos_habilitados: true },
      modulos: [],
    })),
    estadoCurso: vi.fn(),
  },
}));
const { api } = await import('../api/client.js');
const { AuthProvider } = await import('../auth/AuthContext.jsx');
const { default: Curso } = await import('../pages/Curso.jsx');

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

function renderCurso() {
  return render(
    <MemoryRouter initialEntries={['/app']}>
      <AuthProvider>
        <Curso />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('Mi curso', () => {
  it('muestra el avance, enlaza los módulos desbloqueados y bloquea los siguientes', async () => {
    api.estadoCurso.mockResolvedValueOnce({
      acceso: { tiene_acceso: true, motivo: 'acceso_activo', dias_restantes: 80, fecha_expiracion: '2027-02-20T12:00:00Z' },
      resumen: { total: 3, aprobados: 1, porcentaje: 33, completo: false, modulo_actual: 'm2' },
      modulos: [modulo(1, 'aprobado'), modulo(2, 'evaluacion'), modulo(3, 'bloqueado')],
    });
    renderCurso();

    expect(await screen.findByText('Capacitación a instructores')).toBeInTheDocument();
    expect(screen.getByText(/de 3 módulos aprobados/)).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Porcentaje del curso aprobado' })).toHaveAttribute('aria-valuenow', '33');
    expect(screen.getByRole('link', { name: /Continuar · Módulo 2/ })).toHaveAttribute('href', '/app/modulos/m2');

    expect(screen.getByRole('link', { name: /Módulo de prueba 1/ })).toHaveAttribute('href', '/app/modulos/m1');
    expect(screen.getByRole('link', { name: /Módulo de prueba 2/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Módulo de prueba 3/ })).not.toBeInTheDocument();
    expect(screen.getByText('Falta la evaluación')).toBeInTheDocument();
    expect(screen.getByText('Bloqueado')).toBeInTheDocument();
  });

  it('sin compra: muestra la tarjeta para comprar y ningún módulo es accesible', async () => {
    api.estadoCurso.mockResolvedValueOnce({
      acceso: { tiene_acceso: false, motivo: 'sin_compra', dias_restantes: 0, fecha_expiracion: null },
      resumen: { total: 2, aprobados: 0, porcentaje: 0, completo: false, modulo_actual: 'm1' },
      modulos: [modulo(1, 'bloqueado'), modulo(2, 'bloqueado')],
    });
    renderCurso();
    expect(await screen.findByRole('heading', { name: 'Comprá el curso para empezar' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /Comprar con Mercado Pago/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Módulo de prueba/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Empezar/ })).not.toBeInTheDocument();
  });
});
