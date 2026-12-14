import React, { useState } from 'react';
import { api } from '../api';

export default function OperationsView({
  operaciones,
  lotes,
  productos,
  onRefresh,
  notify,
}) {
  const productosVigentes = productos.filter((p) => p.vigente);
  const allDetalles = lotes.flatMap((l) => l.detalles || []);

  const [consoleMode, setConsoleMode] = useState('fefo');
  const [filtroTipo, setFiltroTipo] = useState('TODAS');

  // Auto-picking FEFO
  const [prodFefo, setProdFefo] = useState(productosVigentes[0]?.id_producto || 1);
  const [cantFefo, setCantFefo] = useState(15);
  const [planFefo, setPlanFefo] = useState(null);
  const [loadingPlan, setLoadingPlan] = useState(false);
  const [executingFefo, setExecutingFefo] = useState(false);

  // Operación manual
  const [tipoManual, setTipoManual] = useState('SALIDA');
  const [detalleManual, setDetalleManual] = useState(allDetalles[0]?.id_detalle_lote || 1);
  const [cantManual, setCantManual] = useState(10);
  const [validarFefo, setValidarFefo] = useState(true);
  const [fefoError, setFefoError] = useState('');
  const [savingManual, setSavingManual] = useState(false);

  const handleSimularPlan = async () => {
    setLoadingPlan(true);
    setPlanFefo(null);
    try {
      const plan = await api.getPlanFefo(Number(prodFefo), Number(cantFefo));
      setPlanFefo(plan);
    } catch (err) {
      notify('error', err.message);
    } finally {
      setLoadingPlan(false);
    }
  };

  const handleEjecutarPickingFefo = async () => {
    setExecutingFefo(true);
    try {
      await api.pickingFefo({
        id_producto: Number(prodFefo),
        cantidad: Number(cantFefo),
      });
      notify('success', 'Picking FEFO ejecutado. Operación SALIDA registrada.');
      setPlanFefo(null);
      await onRefresh();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setExecutingFefo(false);
    }
  };

  const handleOperacionManual = async (e) => {
    e.preventDefault();
    setFefoError('');
    setSavingManual(true);
    try {
      await api.crearOperacion({
        tipo: tipoManual,
        detalles: [
          {
            id_detalle_lote: Number(detalleManual),
            cantidad: Number(cantManual),
          },
        ],
        aplicar_ajuste_inventario: true,
        validar_fefo: validarFefo,
      });
      notify('success', `Operación ${tipoManual} registrada correctamente.`);
      await onRefresh();
    } catch (err) {
      setFefoError(err.message);
      notify('error', err.message);
    } finally {
      setSavingManual(false);
    }
  };

  const opsFiltradas = operaciones.filter((op) =>
    filtroTipo === 'TODAS' ? true : op.tipo === filtroTipo
  );

  return (
    <div className="flex flex-col">
      {/* Consola superior horizontal con selector de modo */}
      <section className="border-b border-zinc-300 bg-zinc-50/70">
        <div className="flex border-b border-zinc-200 bg-white px-6 text-xs">
          <button
            onClick={() => setConsoleMode('fefo')}
            className={`border-b-2 py-3 pr-6 font-semibold uppercase tracking-wider ${
              consoleMode === 'fefo'
                ? 'border-zinc-900 text-zinc-950'
                : 'border-transparent text-zinc-400 hover:text-zinc-700'
            }`}
          >
            Picking dirigido FEFO automático
          </button>
          <button
            onClick={() => setConsoleMode('manual')}
            className={`border-b-2 px-6 py-3 font-semibold uppercase tracking-wider ${
              consoleMode === 'manual'
                ? 'border-zinc-900 text-zinc-950'
                : 'border-transparent text-zinc-400 hover:text-zinc-700'
            }`}
          >
            Registro manual de movimiento (Validación FEFO)
          </button>
        </div>

        <div className="px-6 py-5">
          {consoleMode === 'fefo' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-12">
                <div className="md:col-span-5">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Producto a despachar
                  </label>
                  <select
                    value={prodFefo}
                    onChange={(e) => {
                      setProdFefo(e.target.value);
                      setPlanFefo(null);
                    }}
                    className="mt-1 w-full border border-zinc-300 bg-white px-3 py-2 text-xs"
                  >
                    {productosVigentes.map((p) => (
                      <option key={p.id_producto} value={p.id_producto}>
                        #{p.id_producto} — {p.nombre}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Cantidad solicitada
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={cantFefo}
                    onChange={(e) => {
                      setCantFefo(e.target.value);
                      setPlanFefo(null);
                    }}
                    className="mt-1 w-full border border-zinc-300 bg-white px-3 py-2 font-mono text-xs"
                  />
                </div>

                <div className="flex gap-2 md:col-span-5">
                  <button
                    type="button"
                    onClick={handleSimularPlan}
                    disabled={loadingPlan}
                    className="border border-zinc-400 bg-white px-4 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-100"
                  >
                    {loadingPlan ? 'Calculando...' : 'Simular asignación FEFO'}
                  </button>
                  <button
                    type="button"
                    onClick={handleEjecutarPickingFefo}
                    disabled={executingFefo}
                    className="bg-[#111315] px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
                  >
                    {executingFefo ? 'Despachando...' : 'Confirmar despacho FEFO'}
                  </button>
                </div>
              </div>

              {planFefo && (
                <div className="border border-zinc-300 bg-white">
                  <div className="flex flex-wrap items-center justify-between border-b border-zinc-200 bg-zinc-50 px-4 py-2 font-mono text-[11px]">
                    <span>
                      Stock apto: {planFefo.stock_total_apto} uds · Solicitado:{' '}
                      {planFefo.cantidad_solicitada} uds
                    </span>
                    <span
                      className={
                        planFefo.suficiente
                          ? 'font-semibold text-emerald-800'
                          : 'font-semibold text-red-800'
                      }
                    >
                      {planFefo.suficiente
                        ? 'COBERTURA COMPLETA'
                        : `FALTANTE: ${planFefo.faltante} UDS`}
                    </span>
                  </div>
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-zinc-200 text-[10px] uppercase text-zinc-500">
                        <th className="px-4 py-2">Detalle</th>
                        <th className="px-3 py-2">Lote</th>
                        <th className="px-3 py-2">Sección</th>
                        <th className="px-3 py-2">Caducidad</th>
                        <th className="px-4 py-2 text-right">Asignado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200">
                      {planFefo.asignaciones.map((a) => (
                        <tr key={a.id_detalle_lote}>
                          <td className="px-4 py-2 font-mono">DL-{a.id_detalle_lote}</td>
                          <td className="px-3 py-2 font-mono">Lote #{a.id_lote}</td>
                          <td className="px-3 py-2 font-mono">S{a.id_seccion}</td>
                          <td className="px-3 py-2 font-mono">
                            {a.fecha_caducidad} ({a.dias_para_vencer}d)
                          </td>
                          <td className="px-4 py-2 text-right font-mono font-semibold">
                            -{a.cantidad_asignada} uds
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleOperacionManual} className="space-y-3">
              <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-12">
                <div className="md:col-span-2">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Tipo
                  </label>
                  <select
                    value={tipoManual}
                    onChange={(e) => setTipoManual(e.target.value)}
                    className="mt-1 w-full border border-zinc-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="SALIDA">SALIDA</option>
                    <option value="ENTRADA">ENTRADA</option>
                  </select>
                </div>
                <div className="md:col-span-6">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Detalle de lote objetivo
                  </label>
                  <select
                    value={detalleManual}
                    onChange={(e) => setDetalleManual(e.target.value)}
                    className="mt-1 w-full border border-zinc-300 bg-white px-3 py-2 font-mono text-xs"
                  >
                    {allDetalles.map((d) => (
                      <option key={d.id_detalle_lote} value={d.id_detalle_lote}>
                        DL-{d.id_detalle_lote} (L{d.id_lote}) | {d.producto_nombre} | Stock:{' '}
                        {d.cantidad} | Vence: {d.fecha_caducidad} [{d.alerta_fefo}]
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Cantidad
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={cantManual}
                    onChange={(e) => setCantManual(e.target.value)}
                    className="mt-1 w-full border border-zinc-300 bg-white px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div className="md:col-span-2">
                  <button
                    type="submit"
                    disabled={savingManual}
                    className="w-full bg-[#111315] px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
                  >
                    {savingManual ? 'Enviando...' : `Registrar ${tipoManual}`}
                  </button>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-zinc-700">
                <input
                  type="checkbox"
                  checked={validarFefo}
                  onChange={(e) => setValidarFefo(e.target.checked)}
                />
                Aplicar validación estricta FEFO (bloquea HTTP 409 si existe un lote más próximo a vencer)
              </label>

              {fefoError && (
                <div className="border-l-2 border-red-800 bg-red-50 px-4 py-2.5 text-xs text-red-900">
                  <span className="font-mono font-semibold uppercase">Rechazo de regla: </span>
                  {fefoError}
                </div>
              )}
            </form>
          )}
        </div>
      </section>

      {/* Libro diario de movimientos (full width) */}
      <section className="flex-1 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 px-6 py-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-zinc-800">
            Libro de operaciones de almacén ({opsFiltradas.length})
          </div>
          <div className="flex gap-1">
            {['TODAS', 'ENTRADA', 'SALIDA'].map((t) => (
              <button
                key={t}
                onClick={() => setFiltroTipo(t)}
                className={`border px-2.5 py-1 font-mono text-[10px] font-semibold uppercase ${
                  filtroTipo === t
                    ? 'border-zinc-900 bg-zinc-900 text-white'
                    : 'border-zinc-300 bg-white text-zinc-600 hover:bg-zinc-100'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-200 bg-zinc-50 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                <th className="px-6 py-2.5">ID Operación</th>
                <th className="px-3 py-2.5">Tipo</th>
                <th className="px-3 py-2.5">Fecha</th>
                <th className="px-6 py-2.5">Líneas afectadas (detalle_operacion)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {opsFiltradas.map((op) => (
                <tr key={op.id_operacion} className="hover:bg-zinc-50">
                  <td className="px-6 py-2.5 font-mono font-semibold text-zinc-900">
                    OP-{op.id_operacion}
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`inline-block border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                        op.tipo === 'ENTRADA'
                          ? 'border-blue-900/30 bg-blue-50 text-blue-950'
                          : 'border-emerald-900/30 bg-emerald-50 text-emerald-950'
                      }`}
                    >
                      {op.tipo}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-mono tabular-nums text-zinc-600">
                    {op.fecha}
                  </td>
                  <td className="px-6 py-2.5 font-mono text-[11px] text-zinc-700">
                    {op.detalles
                      .map((d) => `DL-${d.id_detalle_lote} (${d.cantidad} uds)`)
                      .join('  |  ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
