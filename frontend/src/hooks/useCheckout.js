import { useCallback, useState } from 'react';
import { api } from '../api/client.js';

/** Inicia la compra de un curso (por su dirección): pide la preferencia a la API y redirige a Mercado Pago. */
export function useCheckout(slug) {
  const [state, setState] = useState({ loading: false, error: null });
  const start = useCallback(async () => {
    setState({ loading: true, error: null });
    try {
      const { url } = await api.checkout(slug);
      window.location.assign(url);
    } catch (error) {
      setState({ loading: false, error });
    }
  }, [slug]);
  return { ...state, start };
}
