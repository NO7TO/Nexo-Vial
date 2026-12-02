import { Link } from 'react-router';
import { api } from '../../api/client.js';
import { useApi } from '../../hooks/useApi.js';
import { Alert } from '../../components/Alert.jsx';
import { formatDateTime, formatMoney, estadoDePago } from '../../lib/format.js';
import { LoadState, PanelHead } from './shared.jsx';

const METODOS = {
  credit_card: 'Tarjeta de crédito',
  debit_card: 'Tarjeta de débito',
  prepaid_card: 'Tarjeta prepaga',
  ticket: 'Efectivo',
  bank_transfer: 'Transferencia',
  account_money: 'Dinero en cuenta',
  atm: 'Cajero',
};

export default function Pagos() {
  const state = useApi((signal) => api.panel.pagos({ signal }), []);
  const loading = LoadState({ state, label: 'Cargando los pagos…' });

  return (
    <>
      <PanelHead kicker="Administración" title="Pagos">
        <p>
          Últimos 200 intentos de compra con Mercado Pago. Los aprobados habilitan el acceso a su curso automáticamente; los reembolsos lo
          quitan. El detalle de cada cobro está en tu cuenta de Mercado Pago.
        </p>
        <p>
          «Sin completar» es una compra que alguien empezó (tocó «Comprar») y nunca pagó: no se cobró nada y no impide eliminar el curso.
        </p>
      </PanelHead>
      {loading ??
        (state.data.pagos.length === 0 ? (
          <Alert tone="info">Todavía no hay pagos.</Alert>
        ) : (
          <div className="table-wrap">
            <table className="table table--panel">
              <thead>
                <tr>
                  <th scope="col">Fecha</th>
                  <th scope="col">Alumno</th>
                  <th scope="col">Curso</th>
                  <th scope="col">Importe</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Medio</th>
                  <th scope="col">Operación</th>
                </tr>
              </thead>
              <tbody>
                {state.data.pagos.map((p) => {
                  const e = estadoDePago(p);
                  return (
                    <tr key={p.id}>
                      <td>{formatDateTime(p.creado_en)}</td>
                      <td>
                        {p.usuario ? (
                          <>
                            <Link to={`/panel/alumnos/${p.usuario.id}`} className="table__title">
                              {p.usuario.nombre}
                            </Link>
                            <small className="table__sub">{p.usuario.email}</small>
                          </>
                        ) : (
                          <span className="muted">Cuenta eliminada</span>
                        )}
                      </td>
                      <td>{p.curso?.titulo ?? <span className="muted">—</span>}</td>
                      <td>
                        {formatMoney(p.monto, p.moneda)}
                        <small className="table__sub">{p.dias_acceso} días</small>
                      </td>
                      <td>
                        <span className={`tag ${e.tag}`} title={p.estado_detalle || undefined}>
                          {e.label}
                        </span>
                      </td>
                      <td>{p.metodo ? (METODOS[p.metodo] ?? p.metodo) : <span className="muted">—</span>}</td>
                      <td>{p.payment_id ? <code>{p.payment_id}</code> : <span className="muted">—</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
    </>
  );
}
