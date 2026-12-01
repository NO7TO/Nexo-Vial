import { useCallback, useState } from 'react';
import { api } from '../api/client.js';

/** Inicia la compra del curso: pide la preferencia a la API y redirige a Mercado Pago. */
export function useCheckout() {
  const [state, setState] = useState({ loading: false, error: null });
  const start = useCallback(async () => {
    setState({ loading: true, error: null });
    try {
      const { url } = await api.checkout();
      window.location.assign(url);
    } catch (error) {
      setState({ loading: false, error });
    }
  }, []);
  return { ...state, start };
}
