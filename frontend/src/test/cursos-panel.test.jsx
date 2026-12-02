import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';

vi.mock('../api/client.js', () => ({
  api: {
    cursos: vi.fn(async () => ({ cursos: [] })),
    panel: { curso: vi.fn(), guardarCurso: vi.fn(), eliminarCurso: vi.fn(), cursos: vi.fn(), crearCurso: vi.fn(), ordenarCursos: vi.fn() },
  },
}));
const { api } = await import('../api/client.js');
const { default: CursoEditor } = await import('../pages/panel/CursoEditor.jsx');
const { default: Cursos } = await import('../pages/panel/Cursos.jsx');

const CURSO = {
  id: 'c1',
  slug: 'manejo-preventivo',
  titulo: 'Capacitación en Manejo Preventivo',
  descripcion: '',
  gratis: false,
  precio: 2490,
  moneda: 'UYU',
  dias_acceso: 90,
  publicado: true,
  orden: 1,
  modulos: 21,
  modulos_publicados: 21,
  accesos_vigentes: 4,
  pagos: 6,
  eliminacion: {
    posible: false,
    code: 'curso_con_modulos',
    motivo: 'Tiene 21 módulos: movelos a otro curso (desde cada módulo) o eliminalos primero.',
    pagos_sin_completar: 0,
  },
};

beforeEach(() => vi.clearAllMocks());

function renderEditor() {
  return render(
    <MemoryRouter initialEntries={['/panel/cursos/c1']}>
      <Routes>
        <Route path="/panel/cursos/:id" element={<CursoEditor />} />
        <Route path="/panel/cursos" element={<p>Lista de cursos</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Panel: editar un curso', () => {
  it('cambia el nombre y la descripción sin tocar la dirección, y lo marca como gratis', async () => {
    const user = userEvent.setup();
    api.panel.curso.mockResolvedValue({ curso: CURSO, mercadopago: { habilitado: true, prueba: false } });
    api.panel.guardarCurso.mockImplementation(async (_id, data) => ({ curso: { ...CURSO, ...data } }));
    renderEditor();

    const nombre = await screen.findByRole('textbox', { name: 'Nombre del curso' });
    expect(screen.getByRole('button', { name: /Guardar cambios/ })).toBeDisabled();
    await user.clear(nombre);
    await user.type(nombre, 'Manejo preventivo para instructores');
    await user.type(screen.getByRole('textbox', { name: /Descripción/ }), 'Curso completo.');
    await user.click(screen.getByRole('button', { name: /Guardar cambios/ }));

    expect(api.panel.guardarCurso).toHaveBeenLastCalledWith('c1', {
      titulo: 'Manejo preventivo para instructores',
      descripcion: 'Curso completo.',
      slug: 'manejo-preventivo',
      gratis: false,
      precio: 2490,
      moneda: 'UYU',
      dias_acceso: 90,
    });
    expect(await screen.findByText('Guardamos los cambios del curso.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Manejo preventivo para instructores' })).toBeInTheDocument();

    // Gratis: el precio y los días ya no se usan.
    await user.click(screen.getByRole('checkbox', { name: /Curso gratuito/ }));
    expect(screen.getByRole('spinbutton', { name: 'Precio' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /Guardar cambios/ }));
    expect(api.panel.guardarCurso).toHaveBeenLastCalledWith('c1', expect.objectContaining({ gratis: true }));
  });

  it('valida la dirección antes de guardar y no deja eliminar un curso con módulos', async () => {
    const user = userEvent.setup();
    api.panel.curso.mockResolvedValue({ curso: CURSO, mercadopago: { habilitado: false } });
    renderEditor();

    const slug = await screen.findByRole('textbox', { name: 'Dirección del curso' });
    await user.clear(slug);
    await user.type(slug, 'con espacios');
    await user.click(screen.getByRole('button', { name: /Guardar cambios/ }));
    expect(api.panel.guardarCurso).not.toHaveBeenCalled();
    expect(screen.getByText(/letras sin tildes, números y guiones/)).toBeInTheDocument();

    expect(screen.getByText('Mercado Pago sin configurar')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Eliminar curso/ })).toBeDisabled();
    expect(screen.getByText(/Tiene 21 módulos: movelos a otro curso/)).toBeInTheDocument();
  });

  it('elimina un curso cuyo único pago es una compra que nunca se completó', async () => {
    const user = userEvent.setup();
    const vacio = {
      ...CURSO,
      modulos: 0,
      modulos_publicados: 0,
      accesos_vigentes: 0,
      pagos: 1,
      eliminacion: { posible: true, code: null, motivo: null, pagos_sin_completar: 1 },
    };
    api.panel.curso.mockResolvedValue({ curso: vacio, mercadopago: { habilitado: true } });
    api.panel.eliminarCurso.mockResolvedValue(null);
    renderEditor();

    await user.click(await screen.findByRole('button', { name: /Eliminar curso/ }));
    expect(screen.getByText(/También se borra una compra que se inició y nunca se pagó \(no se cobró nada\)/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sí, eliminar el curso' }));
    expect(api.panel.eliminarCurso).toHaveBeenCalledWith('c1');
    expect(await screen.findByText('Lista de cursos')).toBeInTheDocument();
  });

  it('pasa el curso a borrador', async () => {
    const user = userEvent.setup();
    api.panel.curso.mockResolvedValue({ curso: CURSO, mercadopago: { habilitado: true } });
    api.panel.guardarCurso.mockResolvedValue({ curso: { ...CURSO, publicado: false } });
    renderEditor();
    await user.click(await screen.findByRole('button', { name: 'Pasar a borrador' }));
    expect(api.panel.guardarCurso).toHaveBeenCalledWith('c1', { publicado: false });
    expect(await screen.findByText(/ya no aparece en el sitio/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Publicar/ })).toBeInTheDocument();
  });
});

describe('Panel: lista de cursos', () => {
  it('muestra cada curso con su estado y precio, y crea uno nuevo', async () => {
    const user = userEvent.setup();
    api.panel.cursos.mockResolvedValue({
      cursos: [
        CURSO,
        { ...CURSO, id: 'c2', slug: 'gratis', titulo: 'Introducción', gratis: true, precio: 0, publicado: false, modulos: 0 },
      ],
      mercadopago: { habilitado: true },
    });
    api.panel.crearCurso.mockResolvedValue({ curso: { ...CURSO, id: 'c3', titulo: 'Manejo defensivo', publicado: false } });
    render(
      <MemoryRouter initialEntries={['/panel/cursos']}>
        <Routes>
          <Route path="/panel/cursos" element={<Cursos />} />
          <Route path="/panel/cursos/:id" element={<p>Editor del curso</p>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('link', { name: 'Capacitación en Manejo Preventivo' })).toHaveAttribute('href', '/panel/cursos/c1');
    expect(screen.getByText(/2\.490 · 90 días/)).toBeInTheDocument();
    expect(screen.getByText('Gratis')).toBeInTheDocument();
    expect(screen.getByText('Borrador')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Módulos de «Introducción»' })).toHaveAttribute('href', '/panel/modulos?curso=c2');

    await user.click(screen.getByRole('button', { name: /Nuevo curso/ }));
    await user.type(screen.getByRole('textbox', { name: 'Nombre del curso' }), 'Manejo defensivo');
    await user.type(screen.getByRole('spinbutton', { name: 'Precio' }), '1500');
    await user.click(screen.getByRole('button', { name: /Crear curso/ }));
    expect(api.panel.crearCurso).toHaveBeenCalledWith({ titulo: 'Manejo defensivo', precio: 1500, moneda: 'UYU', dias_acceso: 90 });
    expect(await screen.findByText('Editor del curso')).toBeInTheDocument();
  });
});
