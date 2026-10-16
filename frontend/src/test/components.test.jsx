import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AccessBanner } from '../components/AccessBanner.jsx';
import { GoogleButton } from '../components/GoogleButton.jsx';
import { formatDuration, pluralDias, firstName } from '../lib/format.js';
import { safeNext } from '../auth/RequireAuth.jsx';

const enDias = (n) => new Date(Date.now() + n * 86_400_000).toISOString();

describe('AccessBanner', () => {
  it('acceso activo: muestra la fecha de vencimiento y los días restantes', () => {
    render(<AccessBanner acceso={{ tiene_acceso: true, dias_restantes: 90, fecha_expiracion: '2027-01-13T15:00:00Z', rol: 'usuario' }} />);
    expect(screen.getByText('Acceso activo')).toBeInTheDocument();
    expect(screen.getByText(/13 de enero de 2027/)).toBeInTheDocument();
    expect(screen.getByText(/quedan 90 días/)).toBeInTheDocument();
  });

  it('avisa cuando faltan 7 días o menos', () => {
    render(<AccessBanner acceso={{ tiene_acceso: true, dias_restantes: 3, fecha_expiracion: enDias(3), rol: 'usuario' }} />);
    expect(screen.getByText('Tu acceso vence en 3 días')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pedir renovación' })).toHaveAttribute('href', expect.stringMatching(/^mailto:/));
  });

  it('avisa cuando vence en menos de 24 horas', () => {
    render(<AccessBanner acceso={{ tiene_acceso: true, dias_restantes: 1, fecha_expiracion: enDias(0.2), rol: 'usuario' }} />);
    expect(screen.getByText('Tu acceso vence en menos de 24 horas')).toBeInTheDocument();
  });

  it('acceso vencido: mensaje de error con opción de renovar', () => {
    render(
      <AccessBanner
        acceso={{ tiene_acceso: false, motivo: 'acceso_expirado', dias_restantes: 0, fecha_expiracion: '2026-10-05T12:00:00Z' }}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Tu acceso a los videos venció');
    expect(screen.getByRole('alert')).toHaveTextContent('5 de octubre de 2026');
    expect(screen.getByRole('link', { name: 'Solicitar renovación' })).toBeInTheDocument();
  });

  it('cuenta desactivada', () => {
    render(<AccessBanner acceso={{ tiene_acceso: false, motivo: 'usuario_inactivo', fecha_expiracion: enDias(10) }} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Tu cuenta está desactivada');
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
  it('formatea duraciones y plurales', () => {
    expect(formatDuration(20)).toBe('0:20');
    expect(formatDuration(3725)).toBe('1:02:05');
    expect(pluralDias(1)).toBe('1 día');
    expect(pluralDias(90)).toBe('90 días');
    expect(firstName('  Ana María Pérez ')).toBe('Ana');
  });

  it('solo permite redirigir a rutas internas del panel', () => {
    expect(safeNext('/app/videos/1')).toBe('/app/videos/1');
    expect(safeNext('https://evil.example')).toBe('/app');
    expect(safeNext('//evil.example')).toBe('/app');
    expect(safeNext(null)).toBe('/app');
  });
});
