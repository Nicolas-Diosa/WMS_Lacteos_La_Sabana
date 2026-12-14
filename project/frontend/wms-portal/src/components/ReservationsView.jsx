import React, { useState } from 'react';
import { api } from '../api';

export default function ReservationsView({
  reservas,
  compradores,
  productos,
  onRefresh,
  notify,
}) {
  const productosVigentes = productos.filter((p) => p.vigente);

  const [filtroEstado, setFiltroEstado] = useState('TODAS');
  const [showCreateBar, setShowCreateBar] = useState(false);

  const [idComprador, setIdComprador] = useState(compradores[0]?.id_comprador || 1);
  const [idProducto, setIdProducto] = useState(productosVigentes[0]?.id_producto || 1);
  const [cantidad, setCantidad] = useState(15);
  const [nuevoComprador, setNuevoComprador] = useState('');
  const [saving, setSaving] = useState(false);

  const handleCrearReserva = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.createReserva({
        id_comprador: Number(idComprador),
        items_producto: [
          {
            id_producto: Number(idProducto),
            cantidad: Number(cantidad),
          },
        ],
      });
      notify('success', 'Reserva registrada con asignación FEFO automática.');
      setShowCreateBar(false);
      await onRefresh();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleCompletar = async (idReserva) => {
    try {
      await api.completarReserva(idReserva);
      notify(
        'success',
        `Reserva #${idReserva} despachada: salida FEFO registrada y stock descontado.`
      );
      await onRefresh();
    } catch (err) {
      notify('error', err.message);
    }
  };

  const handleEliminar = async (idReserva) => {
    try {
      await api.deleteReserva(idReserva);
      notify('success', `Reserva #${idReserva} anulada.`);
      await onRefresh();
    } catch (err) {
      notify('error', err.message);
    }
  };

  const handleCrearComprador = async (e) => {
    e.preventDefault();
    if (!nuevoComprador.trim()) return;
    try {
      await api.createComprador({ nombre: nuevoComprador.trim() });
      setNuevoComprador('');
      notify('success', 'Comprador incorporado al directorio.');
      await onRefresh();
    } catch (err) {
      notify('error', err.message);
    }
  };

  const reservasFiltradas = reservas.filter((r) => {
    if (filtroEstado === 'PENDIENTES') return !r.completada;
    if (filtroEstado === 'COMPLETADAS') return r.completada;
    return true;
  });

  return (
    <div className="grid min-h-full grid-cols-1 divide-y divide-zinc-200 lg:grid-cols-12 lg:divide-x lg:divide-y-0">
      {/* Panel izquierdo (8 cols): Cola de reservas OMS */}
      <div className="flex flex-col bg-white lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-zinc-50 px-5 py-3">
          <div className="flex items-center gap-1">
            {['TODAS', 'PENDIENTES', 'COMPLETADAS'].map((st) => (
              <button
                key={st}
                onClick={() => setFiltroEstado(st)}
                className={`border px-2.5 py-1 font-mono text-[10px] font-semibold uppercase ${
                  filtroEstado === st
                    ? 'border-zinc-900 bg-zinc-900 text-white'
                    : 'border-zinc-300 bg-white text-zinc-600 hover:bg-zinc-100'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <button
            onClick={() => setShowCreateBar((v) => !v)}
            className="bg-[#111315] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            {showCreateBar ? 'Ocultar formulario' : '+ Nueva reserva FEFO'}
          </button>
        </div>

        {/* Franja plegable de creación */}
        {showCreateBar && (
          <form
            onSubmit={handleCrearReserva}
            className="grid grid-cols-1 items-end gap-3 border-b border-zinc-300 bg-zinc-100/70 px-5 py-4 sm:grid-cols-12"
          >
            <div className="sm:col-span-4">
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-600">
                Comprador / Punto de venta
              </label>
              <select
                value={idComprador}
                onChange={(e) => setIdComprador(e.target.value)}
                className="mt-1 w-full border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
              >
                {compradores.map((c) => (
                  <option key={c.id_comprador} value={c.id_comprador}>
                    #{c.id_comprador} — {c.nombre}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-4">
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-600">
                Producto
              </label>
              <select
                value={idProducto}
                onChange={(e) => setIdProducto(e.target.value)}
                className="mt-1 w-full border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
              >
                {productosVigentes.map((p) => (
                  <option key={p.id_producto} value={p.id_producto}>
                    #{p.id_producto} — {p.nombre}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-600">
                Cantidad
              </label>
              <input
                type="number"
                min="1"
                required
                value={cantidad}
                onChange={(e) => setCantidad(e.target.value)}
                className="mt-1 w-full border border-zinc-300 bg-white px-2.5 py-1.5 font-mono text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={saving}
                className="w-full bg-[#1e3a5f] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#162d4a] disabled:opacity-50"
              >
                {saving ? 'Asignando...' : 'Crear'}
              </button>
            </div>
          </form>
        )}

        {/* Tabla de reservas */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-200 bg-white text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                <th className="px-5 py-2.5">Ref.</th>
                <th className="px-3 py-2.5">Comprador</th>
                <th className="px-3 py-2.5">Estado</th>
                <th className="px-3 py-2.5">Lotes asignados</th>
                <th className="px-5 py-2.5 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {reservasFiltradas.map((r) => (
                <tr key={r.id_reserva} className="hover:bg-zinc-50">
                  <td className="px-5 py-3 font-mono font-semibold text-zinc-900">
                    RES-{r.id_reserva}
                  </td>
                  <td className="px-3 py-3 font-medium text-zinc-900">
                    {r.comprador_nombre}
                  </td>
                  <td className="px-3 py-3">
                    <span
                      className={`inline-block border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                        r.completada
                          ? 'border-emerald-800/30 bg-emerald-50 text-emerald-900'
                          : 'border-amber-700/40 bg-amber-50 text-amber-900'
                      }`}
                    >
                      {r.completada ? 'Completada' : 'Pendiente'}
                    </span>
                  </td>
                  <td className="px-3 py-3 font-mono text-[11px] text-zinc-600">
                    {r.detalles
                      .map((d) => `DL-${d.id_detalle_lote}: ${d.cantidad} uds`)
                      .join(' · ')}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 text-right">
                    {!r.completada ? (
                      <div className="inline-flex gap-1.5">
                        <button
                          onClick={() => handleCompletar(r.id_reserva)}
                          className="bg-[#111315] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-zinc-800"
                        >
                          Despachar FEFO
                        </button>
                        <button
                          onClick={() => handleEliminar(r.id_reserva)}
                          className="border border-red-300 px-2 py-1 text-[11px] text-red-800 hover:bg-red-50"
                        >
                          Anular
                        </button>
                      </div>
                    ) : (
                      <span className="font-mono text-[10px] uppercase text-zinc-400">
                        Cerrada
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Panel derecho (4 cols): Directorio de compradores */}
      <div className="flex flex-col bg-zinc-50/50 lg:col-span-4">
        <div className="border-b border-zinc-200 bg-zinc-50 px-5 py-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-800">
            Directorio de compradores ({compradores.length})
          </h3>
        </div>

        <form
          onSubmit={handleCrearComprador}
          className="flex gap-2 border-b border-zinc-200 bg-white px-5 py-3"
        >
          <input
            type="text"
            maxLength={50}
            placeholder="Nuevo local, canal o cadena..."
            value={nuevoComprador}
            onChange={(e) => setNuevoComprador(e.target.value)}
            className="flex-1 border border-zinc-300 px-2.5 py-1.5 text-xs focus:border-zinc-900 focus:outline-none"
          />
          <button
            type="submit"
            className="border border-zinc-900 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800"
          >
            Agregar
          </button>
        </form>

        <div className="divide-y divide-zinc-200">
          {compradores.map((c) => (
            <div
              key={c.id_comprador}
              className="flex items-center justify-between px-5 py-2.5 text-xs"
            >
              <span className="text-zinc-800">{c.nombre}</span>
              <span className="font-mono text-[11px] text-zinc-400">
                ID-{c.id_comprador}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
