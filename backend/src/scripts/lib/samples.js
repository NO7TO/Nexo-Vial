// Módulos de ejemplo de Nexo Vial (basados en la «Capacitación a instructores de escuelas de conducir»).
// Sirven para probar la plataforma en desarrollo; en producción los módulos se cargan desde el panel.

const op = (texto, correcta = false) => ({ texto, correcta });

export const SAMPLES = [
  {
    slug: 'el-alumno-como-protagonista',
    seccion: 'El alumno',
    titulo: 'El alumno como protagonista',
    descripcion:
      'Del primer contacto al examen: la entrevista inicial, el plan personalizado y por qué el permiso de conducir es parte del proceso, no el objetivo.',
    preguntas: [
      {
        enunciado: '¿Cuál es el objetivo primordial de la formación del alumno?',
        opciones: [
          op('Aprobar el examen para obtener el permiso lo antes posible'),
          op('Formar conductores seguros y eficientes; el examen es parte del proceso', true),
          op('Completar la cantidad mínima de clases'),
          op('Aprender la teoría sin necesidad de práctica'),
        ],
        explicacion:
          'La meta es una base muy fuerte en la materia de conducir. El examen u obtención del permiso es parte del proceso, no el objetivo.',
      },
      {
        enunciado: '¿Para qué se usa la entrevista inicial?',
        opciones: [
          op('Para armar un plan personalizado y adecuado a cada persona', true),
          op('Solo para completar datos administrativos'),
          op('Para decidir con qué vehículo va a rendir'),
          op('Para cobrar el curso por adelantado'),
        ],
        explicacion:
          'Con lo que surge de la entrevista se arma un plan que contempla horarios, cantidad de clases por semana y el perfil de cada alumno.',
      },
      {
        enunciado: '¿Cuándo debe leer o ver el alumno el soporte teórico?',
        opciones: [
          op('Después de rendir el examen'),
          op('Solo si lo pide'),
          op('Antes de comenzar la parte práctica', true),
          op('Durante la práctica en la vía'),
        ],
        explicacion: 'El soporte teórico (PDF, videos o papel) debe leerse o verse obligatoriamente antes de comenzar la práctica.',
      },
    ],
  },
  {
    slug: 'estres-y-aprendizaje',
    seccion: 'Psicología del aprendizaje',
    titulo: 'Estrés y aprendizaje: la ley de Yerkes-Dodson',
    descripcion:
      'Cómo influye el nivel de activación en el rendimiento al volante, la diferencia entre eustrés y distrés, y qué hacer para que el alumno aprenda en su punto óptimo.',
    preguntas: [
      {
        enunciado: '¿Qué relaciona la ley de Yerkes-Dodson?',
        opciones: [
          op('La velocidad y la distancia de frenado'),
          op('El nivel de activación (estrés, ansiedad o alerta) y el rendimiento en una tarea', true),
          op('La edad y la experiencia del conductor'),
          op('Las horas de práctica y el resultado del examen'),
        ],
        explicacion: 'También se la conoce como el modelo de la U invertida: el rendimiento depende del nivel de activación.',
      },
      {
        enunciado: 'Según el modelo de la U invertida, ¿cuándo se rinde mejor?',
        opciones: [
          op('Con el menor estrés posible'),
          op('Con el mayor estrés posible'),
          op('Con un nivel de activación intermedio u óptimo', true),
          op('El nivel de estrés no influye'),
        ],
        explicacion:
          'Poca activación lleva a la inactividad y demasiada, a la ansiedad y al agotamiento. El mejor rendimiento está en el medio.',
      },
      {
        enunciado: '¿Qué caracteriza al eustrés?',
        opciones: [
          op('Es una demanda que siempre desgasta y enferma'),
          op('Se vive como un desafío estimulante y manejable', true),
          op('Es lo mismo que el distrés'),
          op('Aparece solo después de un siniestro'),
        ],
        explicacion:
          'El eustrés moviliza la atención y el esfuerzo. El distrés se vive como una demanda desagradable o difícil de afrontar.',
      },
    ],
  },
  {
    slug: 'tipos-de-conductores',
    seccion: 'Psicología del aprendizaje',
    titulo: 'Tipos de conductores según su perfil',
    descripcion:
      'Agresivo, ansioso, temerario, distraído y prudente: cómo reconocer cada perfil en clase y adaptar la enseñanza para llevar al alumno hacia una conducción preventiva.',
    preguntas: [
      {
        enunciado: '¿Qué caracteriza al conductor prudente o cauteloso?',
        opciones: [
          op('Prioriza la conducción preventiva y mantiene la calma ante imprevistos', true),
          op('Asume riesgos por exceso de confianza'),
          op('Abusa de la bocina y acelera de forma impulsiva'),
          op('Usa el celular mientras conduce'),
        ],
        explicacion: 'Es el perfil al que apuntamos: respeta las señales, anticipa y mantiene la calma.',
      },
      {
        enunciado: 'Un alumno con tensión muscular y miedo, que duda ante cada maniobra, muestra un perfil…',
        opciones: [op('Temerario'), op('Ansioso o nervioso', true), op('Agresivo'), op('Distraído')],
        explicacion: 'El conductor ansioso presenta tensión y miedo, lo que puede volverlo titubeante o propenso a errores bajo presión.',
      },
      {
        enunciado: '¿Qué perfil viola las normas con frecuencia y busca sensaciones?',
        opciones: [op('Distraído'), op('Prudente'), op('Temerario', true), op('Ansioso')],
        explicacion: 'El temerario asume riesgos elevados por exceso de confianza o deseo de adrenalina.',
      },
    ],
  },
  {
    slug: 'preconduccion-y-mantenimiento',
    seccion: 'El vehículo',
    titulo: 'Preconducción y mantenimiento',
    descripcion:
      'Inspección exterior, chequeo de luces y fluidos, postura, espejos y cinto de seguridad: todo lo que se revisa antes de iniciar la marcha.',
    preguntas: [
      {
        enunciado: '¿Qué se ajusta antes de iniciar la marcha?',
        opciones: [
          op('La postura en el asiento, los espejos y el cinto de seguridad', true),
          op('Nada: se ajusta en movimiento'),
          op('Solo los espejos'),
          op('Solo la radio y el aire acondicionado'),
        ],
        explicacion: 'La preconducción incluye postura, ajuste de espejos y evaluación de puntos ciegos, y ajuste del cinto de seguridad.',
      },
      {
        enunciado: 'Usar el oído, el tacto, el olfato y la vista para anticipar una falla es mantenimiento…',
        opciones: [op('Correctivo'), op('Preventivo'), op('Predictivo', true), op('De emergencia')],
        explicacion: 'El mantenimiento predictivo usa los sentidos para detectar una falla antes de que ocurra.',
      },
      {
        enunciado: 'El cambio de aceite, filtros y pastillas de freno en forma programada es mantenimiento…',
        opciones: [op('Predictivo'), op('Preventivo', true), op('Correctivo'), op('Opcional')],
        explicacion: 'El preventivo se realiza de forma programada. El correctivo reemplaza lo que ya se dañó.',
      },
    ],
  },
  {
    slug: 'balance-embrague-acelerador',
    seccion: 'Técnica de conducción',
    titulo: 'Balance embrague / acelerador y marchas',
    descripcion:
      'La transmisión de potencia explicada de forma simple, el balance entre pedales para cada salida y la sincronización de marchas mirando el cuentarrevoluciones.',
    preguntas: [
      {
        enunciado: 'Para salir con el vehículo, ¿qué se hace primero?',
        opciones: [
          op('Acelerar a fondo'),
          op('Soltar el freno, después acelerar y gestionar la potencia con el embrague', true),
          op('Soltar el embrague de golpe'),
          op('Poner segunda'),
        ],
        explicacion: 'Primero se suelta el freno; luego se acelera y con el embrague se gestiona la potencia que llega a las ruedas.',
      },
      {
        enunciado: '¿Dónde conviene que el alumno mire la aceleración?',
        opciones: [
          op('En el velocímetro'),
          op('En el cuentarrevoluciones (RPM)', true),
          op('En el indicador de combustible'),
          op('En los espejos'),
        ],
        explicacion: 'Acostumbrar al alumno a mirar las RPM le permite dosificar la potencia y elegir el momento del cambio.',
      },
      {
        enunciado: '¿Entre cuántas RPM se recomienda hacer el cambio ascendente?',
        opciones: [op('Entre 1000 y 1500'), op('Entre 2000 y 2500', true), op('Entre 3500 y 4000'), op('Al llegar al corte')],
        explicacion:
          'Cada vez que el cuentarrevoluciones llega a 2000 o 2500 vueltas se realiza el aumento de cambio, con delicadeza y sin bajar la cabeza.',
      },
    ],
  },
  {
    slug: 'intersecciones',
    seccion: 'Maniobras',
    titulo: 'Intersecciones: anticipar y reaccionar',
    descripcion:
      'Cómo afrontar los cruces de forma preventiva: señalización, ubicación para girar, ancho de la calzada y el método de apoyar el pie sobre el freno antes del cruce.',
    preguntas: [
      {
        enunciado: '¿Qué propone el método preventivo unos metros antes de un cruce?',
        opciones: [
          op('Acelerar para cruzar más rápido'),
          op('Sacar el pie del acelerador y apoyarlo sobre el freno, sin frenar', true),
          op('Tocar bocina'),
          op('Frenar a fondo siempre'),
        ],
        explicacion:
          'El vehículo pierde un poco de velocidad y eso da más tiempo para ver el entorno, la señalización y el flujo vehicular.',
      },
      {
        enunciado: 'A 40 km/h, ¿cuántos metros recorre un vehículo por segundo, aproximadamente?',
        opciones: [op('4 metros'), op('11 metros', true), op('25 metros'), op('40 metros')],
        explicacion: 'A 40 km/h se recorren unos 11 metros por segundo: muchas veces, el ancho de la calle.',
      },
      {
        enunciado: 'Tener el pie apoyado en el freno antes del cruce, ¿cuánto tiempo ahorra en la frenada?',
        opciones: [op('Nada'), op('Alrededor de 1 segundo', true), op('5 segundos'), op('10 segundos')],
        explicacion: 'Ese segundo, a 40 km/h, equivale a unos 11 metros menos de recorrido antes de empezar a frenar.',
      },
    ],
  },
];
