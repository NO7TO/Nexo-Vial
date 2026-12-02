/** Sale del sitio (por ejemplo, a pagar en Mercado Pago). En un módulo aparte para poder simularlo en los tests. */
export function irA(url) {
  window.location.assign(url);
}
