import React, { useEffect, useState } from 'react';
import { api, badgeFefo } from '../api';

export default function InventoryView({
  lotes,
  productos,
  secciones,
  estados,
  onRefresh,
  notify,
}) {
  const today = new Date().toISOString().slice(0, 10);
  const in20Days = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10);

  const [selectedLoteId, setSelectedLoteId] = useState(lotes[0]?.id_lote || null);
  const [inspectorTab, setInspectorTab] = useState('detalles');
  const [trazabilidad, setTrazabilidad] = useState(null);
  const [loadingTraza, setLoadingTraza] = useState(false);

  const [filtroTexto, setFiltroTexto] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('TODOS');
  const [showDrawer, setShowDrawer] = useState(false);

  const productosVigentes = productos.filter((p) => p.vigente);
  const [fechaRecepcion, setFechaRecepcion] = useState(today);
  const [detallesForm, setDetallesForm] = useState([
    {
      id_producto: productosVigentes[0]?.id_producto || 1,
      id_seccion: secciones[0]?.id_seccion || 1,
      cantidad: 50,
      fecha_produccion: today,
      fecha_caducidad: in20Days,
    },
  ]);
  const [saving, setSaving] = useState(false);

  const lotesFiltrados = lotes.filter((l) => {
    if (filtroEstado !== 'TODOS' && l.estado !== filtroEstado) return false;
    if (!filtroTexto.trim()) return true;
    const q = filtroTexto.toLowerCase();
    return (
      String(l.id_lote).includes(q) ||
      (l.estado || '').toLowerCase().includes(q) ||
      l.detalles.some(
        (d) =>
          (d.producto_nombre || '').toLowerCase().includes(q) ||
          (d.seccion_encargado || '').toLowerCase().includes(q)
      )
    );
  });

  useEffect(() => {
    if (!lotesFiltrados.some((l) => l.id_lote === selectedLoteId)) {
      setSelectedLoteId(lotesFiltrados[0]?.id_lote || null);
    }
  }, [lotes, filtroEstado, filtroTexto, selectedLoteId, lotesFiltrados]);

  const selectedLote = lotes.find((l) => l.id_lote === selectedLoteId) || null;

  useEffect(() => {
    if (inspectorTab === 'trazabilidad' && selectedLoteId) {
      setLoadingTraza(true);
      api
        .getTrazabilidadLote(selectedLoteId)
        .then((data) => setTrazabilidad(data))
        .catch((err) => notify('error', err.message))
        .finally(() => setLoadingTraza(false));
    }
  }, [inspectorTab, selectedLoteId, notify]);

  const addLinea = () => {
    setDetallesForm((prev) => [
      ...prev,
      {
        id_producto: productosVigentes[0]?.id_producto || 1,
        id_seccion: secciones[0]?.id_seccion || 1,
        cantidad: 30,
        fecha_produccion: today,
        fecha_caducidad: in20Days,
      },
    ]);
  };

  const updateLinea = (idx, field, value) => {
    setDetallesForm((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row))
    );
  };

  const removeLinea = (idx) => {
    setDetallesForm((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleRecepcion = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.recepcionarLote({
        fecha_recepcion: fechaRecepcion,
        id_estado: 1,
        detalles: detallesForm.map((d) => ({
          id_producto: Number(d.id_producto),
          id_seccion: Number(d.id_seccion),
          cantidad: Number(d.cantidad),
          fecha_produccion: d.fecha_produccion,
          fecha_caducidad: d.fecha_caducidad,
        })),
      });
      notify('success', `Lote #${res.lote.id_lote} recepcionado y operación ENTRADA registrada.`);
      setShowDrawer(false);
      setSelectedLoteId(res.lote.id_lote);
      await onRefresh();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleBloqueo = async (lote) => {
    const estadoBloq = estados.find((e) => e.estado === 'bloqueado_calidad');
    const estadoDisp = estados.find((e) => e.estado === 'disponible');
    if (!estadoBloq || !estadoDisp) return;
    const nuevoId =
      lote.estado === 'bloqueado_calidad' ? estadoDisp.id_estado : estadoBloq.id_estado;
    try {
      await api.cambiarEstadoLote(lote.id_lote, nuevoId);
      notify('success', `Estado del lote #${lote.id_lote} actualizado.`);
      await onRefresh();
    } catch (err) {
      notify('error', err.message);
    }
  };

  return (
    <div className="flex h-full flex-col">
      {/* Barra de herramientas superior */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 bg-white px-5 py-3">
        <div className="flex flex-wrap items-center gap-1">
          {['TODOS', 'disponible', 'agotado', 'bloqueado_calidad'].map((est) => (
            <button
              key={est}
              onClick={() => setFiltroEstado(est)}
              className={`border px-2.5 py-1 text-[11px] font-medium uppercase tracking-wider ${
                filtroEstado === est
                  ? 'border-zinc-900 bg-zinc-900 text-white'
                  : 'border-zinc-300 bg-white text-zinc-600 hover:bg-zinc-100'
              }`}
            >
              {est === 'TODOS' ? 'Todos' : est.replace('_', ' ')}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            placeholder="Filtrar por lote, producto o sección..."
            value={filtroTexto}
            onChange={(e) => setFiltroTexto(e.target.value)}
            className="w-64 border border-zinc-300 bg-white px-3 py-1.5 text-xs focus:border-zinc-900 focus:outline-none"
          />
          <button
            onClick={() => setShowDrawer(true)}
            className="bg-[#111315] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            + Recepcionar lote
          </button>
        </div>
      </div>

      {/* Distribución Maestro-Detalle */}
      <div className="grid flex-1 grid-cols-1 divide-y divide-zinc-200 lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        {/* Columna izquierda (4 cols): Directorio maestro de lotes */}
        <div className="bg-zinc-50/50 lg:col-span-4">
          <div className="border-b border-zinc-200 px-4 py-2 font-mono text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
            Lotes registrados ({lotesFiltrados.length})
          </div>
          <div className="divide-y divide-zinc-200">
            {lotesFiltrados.map((lote) => {
              const isSelected = lote.id_lote === selectedLoteId;
              return (
                <button
                  key={lote.id_lote}
                  type="button"
                  onClick={() => {
                    setSelectedLoteId(lote.id_lote);
                    setTrazabilidad(null);
                  }}
                  className={`flex w-full items-center justify-between border-l-2 px-4 py-3 text-left transition-colors ${
                    isSelected
                      ? 'border-zinc-900 bg-white'
                      : 'border-transparent hover:bg-zinc-100'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-zinc-950">
                        LOTE #{lote.id_lote}
                      </span>
                      <span
                        className={`border px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase ${
                          lote.estado === 'disponible'
                            ? 'border-emerald-800/30 bg-emerald-50 text-emerald-900'
                            : lote.estado === 'bloqueado_calidad'
                            ? 'border-zinc-600 bg-zinc-200 text-zinc-900'
                            : 'border-zinc-300 bg-zinc-100 text-zinc-500'
                        }`}
                      >
                        {lote.estado}
                      </span>
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-zinc-500">
                      Recepción: {lote.fecha_recepcion} · {lote.detalles.length} referencias
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-sm font-semibold tabular-nums text-zinc-900">
                      {lote.cantidad_total}
                    </div>
                    <div className="font-mono text-[10px] text-zinc-400">uds</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Columna derecha (8 cols): Inspector de detalle y trazabilidad integrada */}
        <div className="flex flex-col bg-white lg:col-span-8">
          {!selectedLote ? (
            <div className="p-8 text-xs text-zinc-500">
              Seleccione un lote de la lista para inspeccionar su contenido y trazabilidad.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 bg-zinc-50 px-6 py-3.5">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h3 className="font-mono text-base font-semibold text-zinc-950">
                      LOTE #{selectedLote.id_lote}
                    </h3>
                    <span className="border border-zinc-300 bg-white px-2 py-0.5 font-mono text-[10px] uppercase text-zinc-700">
                      {selectedLote.estado}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-zinc-500">
                    Fecha de recepción: {selectedLote.fecha_recepcion} · Existencia total:{' '}
                    {selectedLote.cantidad_total} uds
                  </p>
                </div>

                {selectedLote.cantidad_total > 0 && (
                  <button
                    onClick={() => handleToggleBloqueo(selectedLote)}
                    className="border border-zinc-400 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100"
                  >
                    {selectedLote.estado === 'bloqueado_calidad'
                      ? 'Liberar bloqueo de calidad'
                      : 'Aplicar bloqueo de calidad'}
                  </button>
                )}
              </div>

              {/* Sub-pestañas del inspector */}
              <div className="flex border-b border-zinc-200 px-6 text-xs">
                <button
                  onClick={() => setInspectorTab('detalles')}
                  className={`border-b-2 py-2.5 pr-5 font-medium ${
                    inspectorTab === 'detalles'
                      ? 'border-zinc-900 text-zinc-950'
                      : 'border-transparent text-zinc-500 hover:text-zinc-800'
                  }`}
                >
                  Detalle de productos (detalle_lote)
                </button>
                <button
                  onClick={() => setInspectorTab('trazabilidad')}
                  className={`border-b-2 px-5 py-2.5 font-medium ${
                    inspectorTab === 'trazabilidad'
                      ? 'border-zinc-900 text-zinc-950'
                      : 'border-transparent text-zinc-500 hover:text-zinc-800'
                  }`}
                >
                  Trazabilidad End-to-End (Operaciones y Reservas)
                </button>
              </div>

              {inspectorTab === 'detalles' ? (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-zinc-200 bg-zinc-50/50 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                        <th className="px-6 py-2.5">ID Detalle</th>
                        <th className="px-3 py-2.5">Producto</th>
                        <th className="px-3 py-2.5">Sección</th>
                        <th className="px-3 py-2.5 text-right">Cantidad</th>
                        <th className="px-3 py-2.5 text-right">Producción</th>
                        <th className="px-3 py-2.5 text-right">Caducidad</th>
                        <th className="px-6 py-2.5 text-right">Estado FEFO</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200">
                      {selectedLote.detalles.map((det) => (
                        <tr key={det.id_detalle_lote} className="hover:bg-zinc-50">
                          <td className="px-6 py-3 font-mono text-[11px] text-zinc-600">
                            DL-{det.id_detalle_lote}
                          </td>
                          <td className="px-3 py-3 font-medium text-zinc-900">
                            {det.producto_nombre}
                          </td>
                          <td className="px-3 py-3 text-zinc-600">
                            S{det.id_seccion} — {det.seccion_encargado}
                          </td>
                          <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums">
                            {det.cantidad}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums text-zinc-600">
                            {det.fecha_produccion}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums text-zinc-900">
                            {det.fecha_caducidad}{' '}
                            <span className="text-zinc-400">({det.dias_para_vencer}d)</span>
                          </td>
                          <td className="px-6 py-3 text-right">
                            <span
                              className={`inline-block px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${badgeFefo(
                                det.alerta_fefo
                              )}`}
                            >
                              {det.alerta_fefo}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="divide-y divide-zinc-200 p-6">
                  {loadingTraza || !trazabilidad ? (
                    <div className="font-mono text-xs text-zinc-500">
                      Consolidando trazabilidad desde operations-service y reservations-service...
                    </div>
                  ) : (
                    trazabilidad.detalles_trazabilidad.map((det) => (
                      <div key={det.id_detalle_lote} className="py-4 first:pt-0">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-2">
                          <div className="text-xs font-semibold text-zinc-900">
                            <span className="mr-2 font-mono text-zinc-500">
                              DL-{det.id_detalle_lote}
                            </span>
                            {det.producto_nombre}
                          </div>
                          <span className="font-mono text-[11px] text-zinc-600">
                            S{det.id_seccion} ({det.seccion_encargado}) · Stock actual:{' '}
                            {det.cantidad} uds
                          </span>
                        </div>

                        <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
                          <div>
                            <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                              Movimientos (operations-service / Flask)
                            </div>
                            {det.operaciones.length === 0 ? (
                              <div className="text-xs text-zinc-400">Sin registros</div>
                            ) : (
                              <table className="w-full border border-zinc-200 text-xs">
                                <tbody className="divide-y divide-zinc-200">
                                  {det.operaciones.map((op) => (
                                    <tr key={`${op.id_operacion}-${op.id_detalle_lote}`}>
                                      <td className="px-2.5 py-1.5 font-mono">OP-{op.id_operacion}</td>
                                      <td className="px-2.5 py-1.5 font-mono font-semibold">
                                        {op.tipo}
                                      </td>
                                      <td className="px-2.5 py-1.5 font-mono text-zinc-500">
                                        {op.fecha}
                                      </td>
                                      <td className="px-2.5 py-1.5 text-right font-mono">
                                        {op.cantidad} uds
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            )}
                          </div>

                          <div>
                            <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                              Reservas OMS (reservations-service / FastAPI)
                            </div>
                            {det.reservas.length === 0 ? (
                              <div className="text-xs text-zinc-400">Sin reservas vinculadas</div>
                            ) : (
                              <table className="w-full border border-zinc-200 text-xs">
                                <tbody className="divide-y divide-zinc-200">
                                  {det.reservas.map((r) => (
                                    <tr key={r.id_reserva}>
                                      <td className="px-2.5 py-1.5 font-mono">RES-{r.id_reserva}</td>
                                      <td className="px-2.5 py-1.5">{r.comprador_nombre}</td>
                                      <td className="px-2.5 py-1.5 font-mono text-[10px] uppercase">
                                        {r.completada ? 'Completada' : 'Pendiente'}
                                      </td>
                                      <td className="px-2.5 py-1.5 text-right font-mono">
                                        {r.cantidad} uds
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            )}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Panel lateral deslizante (Drawer recto) para Recepción de Lote */}
      {showDrawer && (
        <div className="fixed inset-0 z-50 flex justify-end bg-zinc-950/40">
          <div className="flex h-full w-full max-w-2xl flex-col border-l border-zinc-300 bg-white">
            <div className="flex items-center justify-between border-b border-zinc-200 bg-[#111315] px-6 py-4 text-white">
              <div>
                <h3 className="text-sm font-semibold uppercase tracking-wider">
                  Recepción de nuevo lote desde planta
                </h3>
                <p className="mt-0.5 text-[11px] text-zinc-400">
                  Crea lote en inventory-lot-service y registra operación ENTRADA en operations-service.
                </p>
              </div>
              <button
                onClick={() => setShowDrawer(false)}
                className="border border-zinc-700 px-2.5 py-1 font-mono text-xs text-zinc-300 hover:bg-zinc-800"
              >
                Cerrar
              </button>
            </div>

            <form onSubmit={handleRecepcion} className="flex flex-1 flex-col justify-between overflow-y-auto p-6">
              <div className="space-y-5">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-600">
                    Fecha de recepción
                  </label>
                  <input
                    type="date"
                    required
                    value={fechaRecepcion}
                    onChange={(e) => setFechaRecepcion(e.target.value)}
                    className="mt-1 border border-zinc-300 px-3 py-1.5 text-xs"
                  />
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between border-b border-zinc-200 pb-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-700">
                      Líneas de producto (detalle_lote)
                    </span>
                    <button
                      type="button"
                      onClick={addLinea}
                      className="border border-zinc-400 px-2.5 py-1 text-[11px] font-medium text-zinc-800 hover:bg-zinc-100"
                    >
                      + Agregar línea
                    </button>
                  </div>

                  <div className="divide-y divide-zinc-200 border border-zinc-200">
                    {detallesForm.map((row, idx) => (
                      <div key={idx} className="grid grid-cols-1 gap-2.5 bg-zinc-50/40 p-3 sm:grid-cols-12">
                        <div className="sm:col-span-5">
                          <label className="block text-[10px] font-semibold uppercase text-zinc-500">
                            Producto
                          </label>
                          <select
                            value={row.id_producto}
                            onChange={(e) => updateLinea(idx, 'id_producto', e.target.value)}
                            className="mt-1 w-full border border-zinc-300 bg-white px-2 py-1.5 text-xs"
                          >
                            {productosVigentes.map((p) => (
                              <option key={p.id_producto} value={p.id_producto}>
                                #{p.id_producto} {p.nombre}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="sm:col-span-5">
                          <label className="block text-[10px] font-semibold uppercase text-zinc-500">
                            Sección de almacén
                          </label>
                          <select
                            value={row.id_seccion}
                            onChange={(e) => updateLinea(idx, 'id_seccion', e.target.value)}
                            className="mt-1 w-full border border-zinc-300 bg-white px-2 py-1.5 text-xs"
                          >
                            {secciones.map((s) => (
                              <option key={s.id_seccion} value={s.id_seccion}>
                                S{s.id_seccion} — {s.encargado}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-semibold uppercase text-zinc-500">
                            Cantidad
                          </label>
                          <input
                            type="number"
                            min="1"
                            required
                            value={row.cantidad}
                            onChange={(e) => updateLinea(idx, 'cantidad', e.target.value)}
                            className="mt-1 w-full border border-zinc-300 bg-white px-2 py-1.5 font-mono text-xs"
                          />
                        </div>
                        <div className="sm:col-span-5">
                          <label className="block text-[10px] font-semibold uppercase text-zinc-500">
                            Fecha producción
                          </label>
                          <input
                            type="date"
                            required
                            value={row.fecha_produccion}
                            onChange={(e) => updateLinea(idx, 'fecha_produccion', e.target.value)}
                            className="mt-1 w-full border border-zinc-300 bg-white px-2 py-1.5 font-mono text-xs"
                          />
                        </div>
                        <div className="sm:col-span-5">
                          <label className="block text-[10px] font-semibold uppercase text-zinc-500">
                            Fecha caducidad
                          </label>
                          <input
                            type="date"
                            required
                            value={row.fecha_caducidad}
                            onChange={(e) => updateLinea(idx, 'fecha_caducidad', e.target.value)}
                            className="mt-1 w-full border border-zinc-300 bg-white px-2 py-1.5 font-mono text-xs"
                          />
                        </div>
                        <div className="flex items-end justify-end sm:col-span-2">
                          {detallesForm.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeLinea(idx)}
                              className="border border-red-300 px-2 py-1.5 text-[11px] text-red-800 hover:bg-red-50"
                            >
                              Quitar
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-6 flex justify-end gap-2 border-t border-zinc-200 pt-4">
                <button
                  type="button"
                  onClick={() => setShowDrawer(false)}
                  className="border border-zinc-300 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="bg-[#111315] px-4 py-2 text-xs font-semibold uppercase tracking-wider text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  {saving ? 'Registrando...' : 'Confirmar recepción'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
