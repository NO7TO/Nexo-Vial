import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';

vi.mock('../api/client.js', async (original) => {
  const real = await original();
  return { ...real, api: { ...real.api, checkout: vi.fn() } };
});
const { api } = await import('../api/client.js');
const { AccessCard } = await import('../components/AccessCard.jsx');
const { ctaCurso, precioDe } = await import('../components/CourseOffer.jsx');
import { GoogleButton } from '../components/GoogleButton.jsx';
import { formatDuration, formatMoney, pluralDias, firstName } from '../lib/format.js';
import { safeNext } from '../auth/RequireAuth.jsx';

const enDias = (n) => new Date(Date.now() + n * 86_400_000).toISOString();
const curso = { slug: 'manejo', titulo: 'Curso', precio: 2490, moneda: 'UYU', dias_acceso: 90, pagos_habilitados: true };
const renderCard = (props) => render(<AccessCard {...props} />, { wrapper: MemoryRouter });

describe('AccessCard', () => {
  it('sin compra: muestra el precio y el botón de Mercado Pago', () => {
    renderCard({ acceso: { tiene_acceso: false, motivo: 'sin_compra', dias_restantes: 0 }, curso });
    expect(screen.getByRole('heading', { name: 'Comprá el curso para empezar' })).toBeInTheDocument();
    expect(screen.getByText(/2\.490/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Comprar con Mercado Pago/ })).toBeInTheDocument();
    expect(screen.getByText(/90 días de acceso/)).toBeInTheDocument();
  });

  it('sin pagos configurados: ofrece escribir en lugar de pagar', () => {
    renderCard({ acceso: { tiene_acceso: false, motivo: 'sin_compra' }, curso: { ...curso, pagos_habilitados: false } });
    expect(screen.queryByRole('button', { name: /Mercado Pago/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Escribinos para comprar/ })).toHaveAttribute('href', expect.stringMatching(/^mailto:/));
  });

  it('acceso vencido: invita a renovar y aclara que el avance se conserva', () => {
    renderCard({ acceso: { tiene_acceso: false, motivo: 'acceso_expirado', fecha_expiracion: '2026-10-05T12:00:00Z' }, curso });
    expect(screen.getByRole('heading', { name: /Renová tu acceso/ })).toBeInTheDocument();
    expect(screen.getByText(/5 de octubre de 2026/)).toBeInTheDocument();
    expect(screen.getByText(/Tu avance queda guardado/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Renovar con Mercado Pago/ })).toBeInTheDocument();
  });

  it('acceso vigente: muestra hasta cuándo', () => {
    renderCard({
      acceso: { tiene_acceso: true, motivo: 'acceso_activo', dias_restantes: 60, fecha_expiracion: '2027-01-30T15:00:00Z' },
      curso,
    });
    expect(screen.getByText(/30 de enero de 2027/)).toBeInTheDocument();
    expect(screen.getByText(/60 días/)).toBeInTheDocument();
  });

  it('avisa cuando faltan 7 días o menos y ofrece renovar', () => {
    renderCard({ acceso: { tiene_acceso: true, motivo: 'acceso_activo', dias_restantes: 3, fecha_expiracion: enDias(3) }, curso });
    expect(screen.getByText('Tu acceso vence en 3 días')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Renovar/ })).toBeInTheDocument();
  });

  it('staff: explica que ve todo y enlaza al panel', () => {
    renderCard({ acceso: { tiene_acceso: true, motivo: 'staff', rol: 'instructor' }, curso });
    expect(screen.getByText('Acceso de instructor')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'panel' })).toHaveAttribute('href', '/panel');
  });

  it('cuenta desactivada', () => {
    renderCard({ acceso: { tiene_acceso: false, motivo: 'usuario_inactivo' }, curso });
    expect(screen.getByRole('alert')).toHaveTextContent('Tu cuenta está desactivada');
  });

  it('curso gratis: no ofrece comprar', () => {
    renderCard({ acceso: { tiene_acceso: true, motivo: 'curso_gratis' }, curso: { ...curso, gratis: true, precio: 0 } });
    expect(screen.getByText(/Curso gratuito/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Mercado Pago/ })).not.toBeInTheDocument();
  });

  it('el botón de compra inicia el pago de ese curso', async () => {
    api.checkout.mockRejectedValueOnce(new Error('Los pagos todavía no están habilitados.'));
    renderCard({ acceso: { tiene_acceso: false, motivo: 'sin_compra' }, curso });
    await userEvent.click(screen.getByRole('button', { name: /Comprar con Mercado Pago/ }));
    expect(api.checkout).toHaveBeenCalledWith('manejo');
    expect(await screen.findByText('Los pagos todavía no están habilitados.')).toBeInTheDocument();
  });
});

describe('presentación de un curso', () => {
  it('precio: gratis, con precio o sin definir', () => {
    expect(precioDe({ gratis: true, precio: 0 })).toBe('Gratis');
    expect(precioDe({ gratis: false, precio: 2490, moneda: 'UYU' })).toMatch(/2\.490/);
    expect(precioDe({ gratis: false, precio: 0 })).toBeNull();
  });

  it('el botón lleva al curso con sesión, o a crear la cuenta y volver a ese curso', () => {
    expect(ctaCurso(curso, true)).toEqual({ to: '/app/cursos/manejo', label: 'Ir al curso' });
    expect(ctaCurso(curso, false)).toEqual({ to: '/registro?next=%2Fapp%2Fcursos%2Fmanejo', label: 'Comprar el curso' });
    expect(ctaCurso({ ...curso, gratis: true }, false).label).toBe('Empezar gratis');
    expect(ctaCurso({ ...curso, precio: 0 }, false)).toMatchObject({ href: expect.stringMatching(/^mailto:/), label: 'Escribinos' });
  });
});

describe('GoogleButton', () => {
  it('es un enlace al inicio del flujo OAuth en la API, con texto aprobado por Google', () => {
    render(<GoogleButton label="Continuar con Google" />);
    const link = screen.getByRole('link', { name: 'Continuar con Google' });
    expect(link).toHaveAttribute('href', '/api/auth/google');
    expect(link).toHaveClass('gsi-button');
  });
});

describe('utilidades', () => {
  it('formatea duraciones, plurales y montos', () => {
    expect(formatDuration(20)).toBe('0:20');
    expect(formatDuration(3725)).toBe('1:02:05');
    expect(pluralDias(1)).toBe('1 día');
    expect(pluralDias(90)).toBe('90 días');
    expect(firstName('  Ana María Pérez ')).toBe('Ana');
    expect(formatMoney(2490, 'UYU')).toMatch(/2\.490/);
    expect(formatMoney(49, 'USD')).toMatch(/49/);
  });

  it('solo permite redirigir a rutas internas del curso o del panel', () => {
    expect(safeNext('/app/modulos/1')).toBe('/app/modulos/1');
    expect(safeNext('/app/cursos/manejo')).toBe('/app/cursos/manejo');
    expect(safeNext('/app/pago?pago=abc')).toBe('/app/pago?pago=abc');
    expect(safeNext('/panel/modulos')).toBe('/panel/modulos');
    expect(safeNext('https://evil.example')).toBe('/app');
    expect(safeNext('//evil.example')).toBe('/app');
    expect(safeNext(null)).toBe('/app');
  });
});
