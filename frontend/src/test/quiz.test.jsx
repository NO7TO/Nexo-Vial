import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../api/client.js', () => ({ api: { evaluacion: vi.fn() } }));
const { api } = await import('../api/client.js');
const { Quiz } = await import('../components/Quiz.jsx');

const modulo = {
  id: 'm1',
  minimo_aprobacion: 100,
  preguntas: [
    {
      id: 'p1',
      enunciado: '¿Primera pregunta?',
      opciones: [
        { id: 'a1', texto: 'Correcta 1' },
        { id: 'b1', texto: 'Incorrecta 1' },
      ],
    },
    {
      id: 'p2',
      enunciado: '¿Segunda pregunta?',
      opciones: [
        { id: 'a2', texto: 'Correcta 2' },
        { id: 'b2', texto: 'Incorrecta 2' },
      ],
    },
  ],
};

describe('Quiz', () => {
  beforeEach(() => api.evaluacion.mockReset());

  it('exige responder todo, marca solo las incorrectas y al aprobar muestra la respuesta correcta', async () => {
    const user = userEvent.setup();
    const onResult = vi.fn();
    render(<Quiz modulo={modulo} onResult={onResult} />);

    const enviar = screen.getByRole('button', { name: /Enviar respuestas/ });
    expect(enviar).toBeDisabled();
    expect(screen.getByText(/responder bien todas las preguntas/)).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Correcta 1' }));
    await user.click(screen.getByRole('radio', { name: 'Incorrecta 2' }));
    expect(enviar).toBeEnabled();

    api.evaluacion.mockResolvedValueOnce({
      aprobado: false,
      aciertos: 1,
      total: 2,
      resultados: [
        { pregunta: 'p1', correcta: true },
        { pregunta: 'p2', correcta: false },
      ],
    });
    await user.click(enviar);

    expect(api.evaluacion).toHaveBeenCalledWith('m1', [
      { pregunta: 'p1', opcion: 'a1' },
      { pregunta: 'p2', opcion: 'b2' },
    ]);
    expect(await screen.findByText('Respondiste bien 1 de 2')).toBeInTheDocument();
    expect(screen.getByText('Esta respuesta no es correcta.')).toBeInTheDocument();
    // La incorrecta se borra para volver a elegir; no se revela cuál era la correcta.
    expect(screen.getByRole('radio', { name: 'Incorrecta 2' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Correcta 1' })).toBeChecked();
    expect(screen.getByRole('button', { name: /Volver a enviar/ })).toBeDisabled();

    await user.click(screen.getByRole('radio', { name: 'Correcta 2' }));
    expect(screen.queryByText('Esta respuesta no es correcta.')).not.toBeInTheDocument();

    api.evaluacion.mockResolvedValueOnce({
      aprobado: true,
      aciertos: 2,
      total: 2,
      siguiente: { id: 'm2', orden: 2, titulo: 'Siguiente' },
      resultados: [
        { pregunta: 'p1', correcta: true, opcion_correcta: 'a1', explicacion: 'Porque sí.' },
        { pregunta: 'p2', correcta: true, opcion_correcta: 'a2', explicacion: '' },
      ],
    });
    await user.click(screen.getByRole('button', { name: /Volver a enviar/ }));

    expect(await screen.findByText('¡Aprobaste el módulo!')).toBeInTheDocument();
    expect(screen.getByText('Porque sí.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /enviar/i })).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Correcta 1' })).toBeDisabled();
    expect(onResult).toHaveBeenLastCalledWith(expect.objectContaining({ aprobado: true }));
  });

  it('muestra el error de la API sin perder las respuestas', async () => {
    const user = userEvent.setup();
    render(<Quiz modulo={modulo} />);
    await user.click(screen.getByRole('radio', { name: 'Correcta 1' }));
    await user.click(screen.getByRole('radio', { name: 'Correcta 2' }));
    api.evaluacion.mockRejectedValueOnce(
      Object.assign(new Error('Primero terminá de ver el video del módulo.'), { code: 'video_no_visto' }),
    );
    await user.click(screen.getByRole('button', { name: /Enviar respuestas/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Primero terminá de ver el video del módulo.');
    expect(screen.getByRole('radio', { name: 'Correcta 2' })).toBeChecked();
  });
});
