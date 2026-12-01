import { Icon } from '../../components/Icon.jsx';

let seq = 0;
const nuevaKey = () => `n${++seq}`;

export const nuevaOpcion = (texto = '', correcta = false) => ({ key: nuevaKey(), texto, correcta });
export const nuevaPregunta = () => ({
  key: nuevaKey(),
  enunciado: '',
  explicacion: '',
  opciones: [nuevaOpcion('', true), nuevaOpcion(), nuevaOpcion()],
});

/** Preguntas de la API → estado del formulario (con claves estables para React). */
export function toFormPreguntas(preguntas = []) {
  return preguntas.map((p) => ({
    key: p.id,
    id: p.id,
    enunciado: p.enunciado,
    explicacion: p.explicacion ?? '',
    opciones: p.opciones.map((o) => ({ key: o.id, id: o.id, texto: o.texto, correcta: o.correcta })),
  }));
}

/** Estado del formulario → cuerpo para la API (conserva los ids: los intentos de los alumnos los referencian). */
export function toPayloadPreguntas(preguntas) {
  return preguntas.map((p) => ({
    id: p.id,
    enunciado: p.enunciado.trim(),
    explicacion: p.explicacion.trim(),
    opciones: p.opciones.map((o) => ({ id: o.id, texto: o.texto.trim(), correcta: o.correcta })),
  }));
}

/** Las mismas reglas que valida la API, para avisar antes de guardar. Devuelve { key: [errores] }. */
export function validarPreguntas(preguntas) {
  const errores = {};
  preguntas.forEach((p) => {
    const e = [];
    if (p.enunciado.trim().length < 3) e.push('Escribí la pregunta.');
    if (p.opciones.length < 2) e.push('Necesita al menos 2 opciones.');
    if (p.opciones.some((o) => !o.texto.trim())) e.push('Completá el texto de todas las opciones (o quitá las que sobran).');
    if (p.opciones.filter((o) => o.correcta).length !== 1) e.push('Marcá cuál es la opción correcta.');
    if (e.length) errores[p.key] = e;
  });
  return errores;
}

function Pregunta({ p, index, total, errores, onChange, onMove, onRemove }) {
  const set = (campos) => onChange({ ...p, ...campos });
  const setOpcion = (key, campos) => set({ opciones: p.opciones.map((o) => (o.key === key ? { ...o, ...campos } : o)) });
  const marcarCorrecta = (key) => set({ opciones: p.opciones.map((o) => ({ ...o, correcta: o.key === key })) });
  const quitarOpcion = (key) => {
    const opciones = p.opciones.filter((o) => o.key !== key);
    // Si se quitó la correcta, se marca la primera para que siempre haya una.
    if (!opciones.some((o) => o.correcta) && opciones.length) opciones[0] = { ...opciones[0], correcta: true };
    set({ opciones });
  };
  const idBase = `pregunta-${p.key}`;

  return (
    <li className={`q-edit ${errores ? 'q-edit--error' : ''}`}>
      <fieldset>
        <legend className="q-edit__legend">Pregunta {index + 1}</legend>
        <div className="q-edit__tools">
          <button
            type="button"
            className="btn btn--icon btn--ghost"
            onClick={() => onMove(-1)}
            disabled={index === 0}
            aria-label={`Subir la pregunta ${index + 1}`}
            title="Subir"
          >
            <Icon name="arrowUp" />
          </button>
          <button
            type="button"
            className="btn btn--icon btn--ghost"
            onClick={() => onMove(1)}
            disabled={index === total - 1}
            aria-label={`Bajar la pregunta ${index + 1}`}
            title="Bajar"
          >
            <Icon name="arrowDown" />
          </button>
          <button
            type="button"
            className="btn btn--icon btn--ghost btn--danger-ghost"
            onClick={onRemove}
            aria-label={`Quitar la pregunta ${index + 1}`}
            title="Quitar"
          >
            <Icon name="trash" />
          </button>
        </div>

        <div className="field">
          <label className="field__label" htmlFor={`${idBase}-enunciado`}>
            Enunciado
          </label>
          <textarea
            id={`${idBase}-enunciado`}
            className="field__input"
            rows={2}
            maxLength={500}
            value={p.enunciado}
            onChange={(e) => set({ enunciado: e.target.value })}
            placeholder="Escribí la pregunta"
          />
        </div>

        <div className="q-edit__options" role="group" aria-label={`Opciones de la pregunta ${index + 1}`}>
          <p className="field__label">Opciones · marcá la correcta</p>
          <p className="field__hint">Los alumnos las ven numeradas y en este orden.</p>
          <ul>
            {p.opciones.map((o, i) => (
              <li key={o.key} className={`q-option ${o.correcta ? 'q-option--correct' : ''}`}>
                <label className="q-option__radio" title="Opción correcta">
                  <input type="radio" name={`${idBase}-correcta`} checked={o.correcta} onChange={() => marcarCorrecta(o.key)} />
                  <span className="sr-only">Marcar la opción {i + 1} como correcta</span>
                </label>
                <label className="sr-only" htmlFor={`${idBase}-op-${o.key}`}>
                  Opción {i + 1}
                </label>
                <span className="q-option__letter" aria-hidden="true">
                  {i + 1}
                </span>
                <input
                  id={`${idBase}-op-${o.key}`}
                  className="field__input"
                  value={o.texto}
                  maxLength={300}
                  onChange={(e) => setOpcion(o.key, { texto: e.target.value })}
                  placeholder={`Opción ${i + 1}`}
                />
                <button
                  type="button"
                  className="btn btn--icon btn--ghost"
                  onClick={() => quitarOpcion(o.key)}
                  disabled={p.opciones.length <= 2}
                  aria-label={`Quitar la opción ${i + 1}`}
                  title="Quitar opción"
                >
                  <Icon name="close" />
                </button>
              </li>
            ))}
          </ul>
          {p.opciones.length < 6 ? (
            <button type="button" className="btn btn--sm btn--ghost" onClick={() => set({ opciones: [...p.opciones, nuevaOpcion()] })}>
              <Icon name="plus" /> Agregar opción
            </button>
          ) : null}
        </div>

        <div className="field">
          <label className="field__label" htmlFor={`${idBase}-explicacion`}>
            Explicación (opcional)
          </label>
          <textarea
            id={`${idBase}-explicacion`}
            className="field__input"
            rows={2}
            maxLength={1000}
            value={p.explicacion}
            onChange={(e) => set({ explicacion: e.target.value })}
            placeholder="Se muestra al alumno cuando aprueba, junto a la respuesta correcta."
          />
        </div>

        {errores ? (
          <ul className="q-edit__errors" role="alert">
            {errores.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        ) : null}
      </fieldset>
    </li>
  );
}

export function QuestionsEditor({ preguntas, onChange, errores = {} }) {
  const update = (index, p) => onChange(preguntas.map((x, i) => (i === index ? p : x)));
  const move = (index, delta) => {
    const destino = index + delta;
    if (destino < 0 || destino >= preguntas.length) return;
    const nueva = preguntas.slice();
    [nueva[index], nueva[destino]] = [nueva[destino], nueva[index]];
    onChange(nueva);
  };
  return (
    <div className="q-editor">
      {preguntas.length ? (
        <ol className="q-editor__list">
          {preguntas.map((p, i) => (
            <Pregunta
              key={p.key}
              p={p}
              index={i}
              total={preguntas.length}
              errores={errores[p.key]}
              onChange={(np) => update(i, np)}
              onMove={(d) => move(i, d)}
              onRemove={() => onChange(preguntas.filter((x) => x.key !== p.key))}
            />
          ))}
        </ol>
      ) : (
        <p className="muted">Este módulo no tiene evaluación: los alumnos lo aprueban al terminar de ver el video.</p>
      )}
      <button
        type="button"
        className="btn btn--outline"
        onClick={() => onChange([...preguntas, nuevaPregunta()])}
        disabled={preguntas.length >= 50}
      >
        <Icon name="plus" /> Agregar pregunta
      </button>
    </div>
  );
}
