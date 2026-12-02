import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// Sistema en claro (jsdom no trae matchMedia): se define antes de cargar el módulo del tema.
window.matchMedia = vi.fn().mockImplementation((query) => ({
  matches: false,
  media: query,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
}));
const { ThemeToggle } = await import('../components/ThemeToggle.jsx');
const { Logo } = await import('../components/Logo.jsx');

beforeEach(() => {
  localStorage.clear();
  document.documentElement.dataset.tema = 'claro';
});

describe('modo oscuro', () => {
  it('el interruptor cambia el tema, lo recuerda y vuelve a seguir al sistema', async () => {
    const user = userEvent.setup();
    render(<ThemeToggle />);
    const sw = screen.getByRole('switch', { name: 'Modo oscuro' });
    expect(sw).toHaveAttribute('aria-checked', 'false');

    await user.click(sw);
    expect(sw).toHaveAttribute('aria-checked', 'true');
    expect(document.documentElement.dataset.tema).toBe('oscuro');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(localStorage.getItem('nexovial_tema')).toBe('oscuro');

    // Volver al mismo tema que el sistema: deja de guardarse (sigue al sistema).
    await user.click(sw);
    expect(sw).toHaveAttribute('aria-checked', 'false');
    expect(document.documentElement.dataset.tema).toBe('claro');
    expect(localStorage.getItem('nexovial_tema')).toBeNull();
  });

  it('arranca marcado si el tema ya es oscuro (lo pone /tema.js antes de cargar)', () => {
    document.documentElement.dataset.tema = 'oscuro';
    render(<ThemeToggle />);
    expect(screen.getByRole('switch', { name: 'Modo oscuro' })).toHaveAttribute('aria-checked', 'true');
  });

  it('el logo del encabezado trae las dos versiones (el CSS muestra la del tema)', () => {
    const { container } = render(<Logo variant="auto" />);
    const imgs = container.querySelectorAll('img');
    expect([...imgs].map((i) => i.getAttribute('src'))).toEqual(['/brand/logo-horizontal.webp', '/brand/logo-horizontal-blanco.webp']);
    expect(imgs[0]).toHaveClass('logo--tema-claro');
    expect(imgs[1]).toHaveClass('logo--tema-oscuro');
  });
});
