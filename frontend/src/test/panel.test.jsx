import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { QuestionsEditor, nuevaPregunta, toFormPreguntas, toPayloadPreguntas, validarPreguntas } from '../pages/panel/QuestionsEditor.jsx';

const api = [
  {
    id: 'aaaaaaaaaaaaaaaaaaaaaaaa',
    enunciado: '¿Qué color tiene el semáforo para detenerse?',
    explicacion: 'Rojo.',
    opciones: [
      { id: 'bbbbbbbbbbbbbbbbbbbbbbbb', texto: 'Rojo', correcta: true },
      { id: 'cccccccccccccccccccccccc', texto: 'Verde', correcta: false },
    ],
  },
];

describe('Editor de preguntas', () => {
  it('conserva los ids al convertir del formulario a la API', () => {
    const payload = toPayloadPreguntas(toFormPreguntas(api));
    expect(payload).toEqual(api);
  });

  it('valida lo mismo que la API: enunciado, textos y una sola correcta', () => {
    const p = nuevaPregunta();
    const errores = validarPreguntas([p]);
    expect(errores[p.key]).toEqual(expect.arrayContaining(['Escribí la pregunta.', expect.stringMatching(/Completá el texto/)]));

    const ok = { ...p, enunciado: '¿Pregunta?', opciones: p.opciones.map((o, i) => ({ ...o, texto: `Opción ${i}` })) };
    expect(validarPreguntas([ok])).toEqual({});

    const sinCorrecta = { ...ok, opciones: ok.opciones.map((o) => ({ ...o, correcta: false })) };
    expect(validarPreguntas([sinCorrecta])[ok.key]).toEqual(['Marcá cuál es la opción correcta.']);
  });

  it('permite agregar preguntas, marcar la correcta y quitar opciones', async () => {
    const user = userEvent.setup();
    let ultimo;
    function Harness() {
      const [preguntas, setPreguntas] = useState(toFormPreguntas(api));
      ultimo = preguntas;
      return <QuestionsEditor preguntas={preguntas} onChange={setPreguntas} />;
    }
    render(<Harness />);

    await user.click(screen.getByRole('button', { name: /Agregar pregunta/ }));
    expect(ultimo).toHaveLength(2);
    const segunda = screen.getByRole('group', { name: 'Opciones de la pregunta 2' });
    await user.click(within(segunda).getByRole('radio', { name: /opción 2 como correcta/ }));
    expect(ultimo[1].opciones.map((o) => o.correcta)).toEqual([false, true, false]);

    await user.click(within(segunda).getByRole('button', { name: 'Quitar la opción 2' }));
    expect(ultimo[1].opciones).toHaveLength(2);
    // Si se quita la correcta, queda marcada la primera para que siempre haya una.
    expect(ultimo[1].opciones[0].correcta).toBe(true);
    expect(within(segunda).getByRole('button', { name: 'Quitar la opción 1' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Quitar la pregunta 1' }));
    expect(ultimo).toHaveLength(1);
  });
});

vi.mock('../api/client.js', () => ({ api: {} }));
