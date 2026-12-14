import React from 'react';

export default function ArchitectureView({ health }) {
  const services = health?.services || [];

  const rows = [
    {
      component: 'wms-portal',
      tech: 'React 18 + Vite + Nginx',
      port: '3000 -> 80',
      provided: 'IWMSPortalUI (HTTP/HTML5)',
      required: 'IWMSGatewayAPI (HTTP/REST + Bearer JWT)',
      db: 'Stateless',
    },
    {
      component: 'api-gateway',
      tech: 'FastAPI + Uvicorn + httpx',
      port: '8000',
      provided: 'IWMSGatewayAPI (HTTP/REST JSON)',
      required: 'IAuthAPI, ICatalogoAlmacenAPI, IInventarioFEFOAPI, IOperacionesAPI, IReservasOMSAPI',
      db: 'Orquestación SOA y filtro JWT',
    },
    {
      component: 'auth-service',
      tech: 'Flask + Gunicorn + PyJWT',
      port: '5005',
      provided: 'IAuthAPI (HTTP/REST JSON · JWT)',
      required: 'IAuthDB (DBConnection TCP:5432)',
      db: 'db-auth:5432 (rol, usuario)',
    },
    {
      component: 'catalog-warehouse-service',
      tech: 'Flask + Gunicorn + SQLAlchemy',
      port: '5001',
      provided: 'ICatalogoAlmacenAPI (HTTP/REST JSON)',
      required: 'ICatalogoDB (DBConnection TCP:5432)',
      db: 'db-catalog:5432 (producto, seccion_almacen)',
    },
    {
      component: 'inventory-lot-service',
      tech: 'FastAPI + Uvicorn + SQLAlchemy',
      port: '5002',
      provided: 'IInventarioFEFOAPI (HTTP/REST JSON)',
      required: 'ICatalogoAlmacenAPI (HTTP), IInventarioDB (DBConnection)',
      db: 'db-inventory:5432 (estado_lote, lote, detalle_lote)',
    },
    {
      component: 'operations-service',
      tech: 'Flask + Gunicorn + SQLAlchemy',
      port: '5003',
      provided: 'IOperacionesAPI (HTTP/REST JSON)',
      required: 'IInventarioFEFOAPI (HTTP), IOperacionesDB (DBConnection)',
      db: 'db-operations:5432 (tipo_operacion, operacion, detalle_operacion)',
    },
    {
      component: 'reservations-service',
      tech: 'FastAPI + Uvicorn + SQLAlchemy',
      port: '5004',
      provided: 'IReservasOMSAPI (HTTP/REST JSON)',
      required: 'IInventarioFEFOAPI, IOperacionesAPI, IReservasDB',
      db: 'db-reservations:5432 (comprador, reserva, detalle_reserva)',
    },
  ];

  return (
    <div className="flex flex-col bg-white">
      {/* Cinta de telemetría en vivo */}
      <div className="border-b border-zinc-200 bg-zinc-50 px-6 py-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-900">
          Estado en vivo de microservicios y bases de datos
        </h2>
      </div>

      <div className="grid grid-cols-1 divide-y divide-zinc-200 border-b border-zinc-300 sm:grid-cols-2 lg:grid-cols-5 lg:divide-x lg:divide-y-0">
        {services.map((s) => (
          <div key={s.service} className="px-5 py-4">
            <div className="flex items-center justify-between font-mono text-[10px]">
              <span className="font-semibold uppercase text-zinc-500">{s.framework}</span>
              <span
                className={`border px-1.5 py-0.5 font-semibold uppercase ${
                  s.status === 'ok'
                    ? 'border-emerald-800/30 bg-emerald-50 text-emerald-900'
                    : 'border-red-800/40 bg-red-50 text-red-900'
                }`}
              >
                {s.status === 'ok' ? 'OK' : s.status}
              </span>
            </div>
            <div className="mt-2 font-mono text-xs font-semibold text-zinc-950">
              {s.service}
            </div>
            <div className="mt-1 text-[11px] text-zinc-500">{s.database}</div>
          </div>
        ))}
      </div>

      {/* Matriz técnica de arquitectura Lollipop */}
      <div className="border-b border-zinc-200 bg-zinc-50 px-6 py-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-900">
          Especificación de componentes, interfaces Lollipop y conectores
        </h3>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-zinc-200 bg-white text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              <th className="px-6 py-2.5">Componente</th>
              <th className="px-3 py-2.5">Tecnología</th>
              <th className="px-3 py-2.5">Puerto</th>
              <th className="px-3 py-2.5">Interfaz provista</th>
              <th className="px-3 py-2.5">Interfaces requeridas</th>
              <th className="px-6 py-2.5">Almacenamiento</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200">
            {rows.map((r) => (
              <tr key={r.component} className="hover:bg-zinc-50">
                <td className="px-6 py-2.5 font-mono font-semibold text-zinc-950">
                  {r.component}
                </td>
                <td className="px-3 py-2.5 text-zinc-700">{r.tech}</td>
                <td className="px-3 py-2.5 font-mono text-zinc-600">{r.port}</td>
                <td className="px-3 py-2.5 font-mono text-[11px] text-[#1e3a5f]">
                  {r.provided}
                </td>
                <td className="px-3 py-2.5 font-mono text-[11px] text-zinc-600">
                  {r.required}
                </td>
                <td className="px-6 py-2.5 font-mono text-[11px] text-zinc-600">{r.db}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
