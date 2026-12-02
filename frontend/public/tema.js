// Aplica el tema (claro u oscuro) antes de que se pinte la página, para que no haya un destello
// del tema equivocado. Es un archivo aparte porque la Content-Security-Policy no permite scripts en línea.
// La elección de la persona (el interruptor del encabezado) se guarda en este navegador; si no eligió,
// se sigue la configuración del sistema.
(function () {
  var tema = null;
  try {
    tema = localStorage.getItem('nexovial_tema');
  } catch (e) {
    /* almacenamiento bloqueado: se usa el del sistema */
  }
  if (tema !== 'claro' && tema !== 'oscuro') {
    tema = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro';
  }
  var html = document.documentElement;
  html.setAttribute('data-tema', tema);
  html.style.colorScheme = tema === 'oscuro' ? 'dark' : 'light';
})();
