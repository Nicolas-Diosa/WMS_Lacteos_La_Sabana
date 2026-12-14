import React from 'react';
import { badgeFefo } from '../api';

export default function DashboardView({ dashboard, onNavigate }) {
  if (!dashboard) {
    return (
      <div className="p-8 font-mono text-xs text-zinc-500">
        Consultando métricas consolidadas en los microservicios...
      </div>
    );
  }

  const { kpis, alertas_detalle, stock_por_producto, stock_por_seccion } = dashboard;
  const maxProdStock = Math.max(...stock_por_producto.map((p) => p.stock_total), 1);
  const maxSecStock = Math.max(...stock_por_seccion.map((s) => s.stock_total), 1);

  const colaFefo = [
    ...(alertas_detalle?.vencidos || []),
    ...(alertas_detalle?.bloqueados || []),
    ...(alertas_detalle?.criticos || []),
    ...(alertas_detalle?.atencion || []),
  ];

  const metrics = [
    {
      label: 'Stock en cuartos fríos',
      value: kpis.stock_total_unidades,
      unit: 'uds',
      meta: `${kpis.lotes_disponibles} lotes activos / ${kpis.lotes_agotados} agotados`,
    },
    {
      label: 'Alertas FEFO críticas',
      value: (kpis.alertas_fefo?.total_criticos || 0) + (kpis.alertas_fefo?.total_vencidos || 0),
      unit: 'lotes',
      meta: `${kpis.alertas_fefo?.total_vencidos || 0} vencidos · ${kpis.alertas_fefo?.unidades_en_riesgo || 0} uds en riesgo`,
      alert: (kpis.alertas_fefo?.total_vencidos || 0) > 0,
    },
    {
      label: 'Reservas pendientes',
      value: kpis.reservas_pendientes,
      unit: 'ord',
      meta: `${kpis.reservas_completadas} despachadas · ${kpis.compradores_activos} compradores`,
    },
    {
      label: 'Operaciones registradas',
      value: kpis.operaciones_entrada + kpis.operaciones_salida,
      unit: 'mov',
      meta: `${kpis.operaciones_entrada} entradas / ${kpis.operaciones_salida} salidas`,
    },
    {
      label: 'Catálogo vigente',
      value: `${kpis.productos_vigentes}/${kpis.productos_totales}`,
      unit: 'SKU',
      meta: `${kpis.secciones_almacen} secciones de almacenamiento`,
    },
  ];

  return (
    <div className="flex flex-col">
      {/* Cinta horizontal de KPIs separada por líneas finas (sin tarjetas flotantes) */}
      <section className="grid grid-cols-2 divide-y divide-zinc-200 border-b border-zinc-300 bg-white lg:grid-cols-5 lg:divide-x lg:divide-y-0">
        {metrics.map((m) => (
          <div key={m.label} className="px-5 py-4">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
              {m.label}
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span
                className={`font-mono text-2xl font-semibold tabular-nums ${
                  m.alert ? 'text-red-800' : 'text-zinc-950'
                }`}
              >
                {m.value}
              </span>
              <span className="font-mono text-[11px] text-zinc-400">{m.unit}</span>
            </div>
            <div className="mt-1 text-[11px] text-zinc-500">{m.meta}</div>
          </div>
        ))}
      </section>

      {/* Mesa de trabajo asimétrica 8 / 4 */}
      <section className="grid grid-cols-1 divide-y divide-zinc-200 lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        {/* Panel principal (8 cols): Cola de prioridad FEFO */}
        <div className="lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-zinc-50 px-5 py-3">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-900">
                Cola prioritaria de rotación FEFO (First Expired, First Out)
              </h2>
              <p className="text-[11px] text-zinc-500">
                Orden estricto ascendente por fecha_caducidad · Bloqueo automático en salidas no conformes
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => onNavigate('inventory')}
                className="border border-zinc-300 bg-white px-3 py-1 text-[11px] font-medium text-zinc-800 hover:bg-zinc-100"
              >
                Recepcionar lote
              </button>
              <button
                onClick={() => onNavigate('operations')}
                className="bg-[#111315] px-3 py-1 text-[11px] font-medium text-white hover:bg-zinc-800"
              >
                Ejecutar picking FEFO
              </button>
            </div>
          </div>

          {colaFefo.length === 0 ? (
            <div className="p-6 text-xs text-zinc-500">
              No se registran lotes vencidos ni próximos a caducar en los próximos 15 días.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 bg-white text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    <th className="px-5 py-2.5">Ref.</th>
                    <th className="px-3 py-2.5">Producto</th>
                    <th className="px-3 py-2.5">Sección / Responsable</th>
                    <th className="px-3 py-2.5 text-right">Stock</th>
                    <th className="px-3 py-2.5 text-right">Caducidad</th>
                    <th className="px-3 py-2.5 text-right">Días</th>
                    <th className="px-5 py-2.5 text-right">Clasificación</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200">
                  {colaFefo.map((item) => (
                    <tr
                      key={item.id_detalle_lote}
                      className="transition-colors hover:bg-zinc-50"
                    >
                      <td className="whitespace-nowrap px-5 py-2.5 font-mono text-[11px] text-zinc-600">
                        DL-{item.id_detalle_lote} / L{item.id_lote}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-zinc-900">
                        {item.producto_nombre}
                      </td>
                      <td className="px-3 py-2.5 text-zinc-600">
                        S{item.id_seccion} — {item.seccion_encargado}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums">
                        {item.cantidad}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono tabular-nums text-zinc-700">
                        {item.fecha_caducidad}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-mono font-semibold tabular-nums ${
                          item.dias_para_vencer < 0
                            ? 'text-red-800'
                            : item.dias_para_vencer <= 7
                            ? 'text-amber-800'
                            : 'text-zinc-700'
                        }`}
                      >
                        {item.dias_para_vencer}d
                      </td>
                      <td className="px-5 py-2.5 text-right">
                        <span
                          className={`inline-block px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${badgeFefo(
                            item.alerta_fefo
                          )}`}
                        >
                          {item.alerta_fefo}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Panel lateral derecho (4 cols): Libros de balance de stock */}
        <div className="flex flex-col divide-y divide-zinc-200 bg-zinc-50/40 lg:col-span-4">
          {/* Balance por producto */}
          <div>
            <div className="border-b border-zinc-200 bg-zinc-50 px-5 py-3">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-800">
                Existencias por producto
              </h3>
            </div>
            <div className="divide-y divide-zinc-200/80 px-5">
              {stock_por_producto.map((p) => {
                const pct = Math.round((p.stock_total / maxProdStock) * 100);
                return (
                  <div key={p.id_producto} className="py-2.5">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-zinc-800">{p.nombre}</span>
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-zinc-700">
                        {p.stock_total} uds ({p.lotes_activos}L)
                      </span>
                    </div>
                    <div className="mt-1.5 h-1 w-full bg-zinc-200">
                      <div className="h-full bg-[#1e3a5f]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Ocupación por cuarto frío */}
          <div>
            <div className="border-b border-zinc-200 bg-zinc-50 px-5 py-3">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-800">
                Distribución por sección de almacén
              </h3>
            </div>
            <div className="divide-y divide-zinc-200/80 px-5">
              {stock_por_seccion.map((s) => {
                const pct = Math.round((s.stock_total / maxSecStock) * 100);
                return (
                  <div key={s.id_seccion} className="py-2.5">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="truncate text-zinc-700">
                        <span className="font-mono text-[10px] text-zinc-400">
                          S{s.id_seccion}
                        </span>{' '}
                        {s.encargado}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-zinc-800">
                        {s.stock_total}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1 w-full bg-zinc-200">
                      <div className="h-full bg-zinc-700" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
