import React, { useState } from 'react';
import { api } from '../api';

export default function CatalogView({ productos, secciones, onRefresh, notify }) {
  const [subTab, setSubTab] = useState('productos');
  const [nombreProd, setNombreProd] = useState('');
  const [encargadoSec, setEncargadoSec] = useState('');

  const handleCrearProducto = async (e) => {
    e.preventDefault();
    if (!nombreProd.trim()) return;
    try {
      await api.createProducto({ nombre: nombreProd.trim(), vigente: true });
      setNombreProd('');
      notify('success', 'Producto incorporado al maestro de catálogo.');
      await onRefresh();
    } catch (err) {
      notify('error', err.message);
    }
  };

  const handleToggleVigente = async (prod) => {
    try {
      await api.updateProducto(prod.id_producto, { vigente: !prod.vigente });
      notify('success', `Estado de "${prod.nombre}" actualizado.`);
      await onRefresh();
    } catch (err) {
      notify('error', err.message);
    }
  };

  const handleCrearSeccion = async (e) => {
    e.preventDefault();
    if (!encargadoSec.trim()) return;
    try {
      await api.createSeccion({ encargado: encargadoSec.trim() });
      setEncargadoSec('');
      notify('success', 'Sección de almacenamiento creada.');
      await onRefresh();
    } catch (err) {
      notify('error', err.message);
    }
  };

  return (
    <div className="flex flex-col bg-white">
      {/* Pestañas de datos maestros */}
      <div className="flex items-center justify-between border-b border-zinc-200 px-6">
        <div className="flex text-xs">
          <button
            onClick={() => setSubTab('productos')}
            className={`border-b-2 py-3 pr-6 font-semibold uppercase tracking-wider ${
              subTab === 'productos'
                ? 'border-zinc-900 text-zinc-950'
                : 'border-transparent text-zinc-400 hover:text-zinc-700'
            }`}
          >
            Maestro de productos ({productos.length})
          </button>
          <button
            onClick={() => setSubTab('secciones')}
            className={`border-b-2 px-6 py-3 font-semibold uppercase tracking-wider ${
              subTab === 'secciones'
                ? 'border-zinc-900 text-zinc-950'
                : 'border-transparent text-zinc-400 hover:text-zinc-700'
            }`}
          >
            Secciones de almacén ({secciones.length})
          </button>
        </div>
        <span className="hidden font-mono text-[11px] text-zinc-400 sm:inline">
          catalog-warehouse-service · Flask · db_catalog
        </span>
      </div>

      {subTab === 'productos' ? (
        <div>
          <form
            onSubmit={handleCrearProducto}
            className="flex flex-wrap items-center gap-2 border-b border-zinc-200 bg-zinc-50 px-6 py-3"
          >
            <input
              type="text"
              maxLength={150}
              placeholder="Registrar nuevo SKU (ej. Queso Brie Madurado 200g)..."
              value={nombreProd}
              onChange={(e) => setNombreProd(e.target.value)}
              className="w-full max-w-md border border-zinc-300 bg-white px-3 py-1.5 text-xs focus:border-zinc-900 focus:outline-none"
            />
            <button
              type="submit"
              className="bg-[#111315] px-4 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800"
            >
              Registrar producto
            </button>
          </form>

          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-200 bg-white text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                <th className="w-28 px-6 py-2.5">id_producto</th>
                <th className="px-3 py-2.5">nombre</th>
                <th className="w-36 px-3 py-2.5">vigente</th>
                <th className="w-40 px-6 py-2.5 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {productos.map((p) => (
                <tr key={p.id_producto} className="hover:bg-zinc-50">
                  <td className="px-6 py-2.5 font-mono text-zinc-500">#{p.id_producto}</td>
                  <td
                    className={`px-3 py-2.5 font-medium ${
                      p.vigente ? 'text-zinc-900' : 'text-zinc-400 line-through'
                    }`}
                  >
                    {p.nombre}
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`inline-block border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                        p.vigente
                          ? 'border-emerald-800/30 bg-emerald-50 text-emerald-900'
                          : 'border-zinc-300 bg-zinc-100 text-zinc-500'
                      }`}
                    >
                      {p.vigente ? 'Vigente' : 'Retirado'}
                    </span>
                  </td>
                  <td className="px-6 py-2.5 text-right">
                    <button
                      onClick={() => handleToggleVigente(p)}
                      className="border border-zinc-300 bg-white px-2.5 py-1 text-[11px] text-zinc-700 hover:bg-zinc-100"
                    >
                      {p.vigente ? 'Retirar de catálogo' : 'Reactivar'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div>
          <form
            onSubmit={handleCrearSeccion}
            className="flex flex-wrap items-center gap-2 border-b border-zinc-200 bg-zinc-50 px-6 py-3"
          >
            <input
              type="text"
              maxLength={50}
              placeholder="Responsable y cuarto frío (máx. 50 caracteres)..."
              value={encargadoSec}
              onChange={(e) => setEncargadoSec(e.target.value)}
              className="w-full max-w-md border border-zinc-300 bg-white px-3 py-1.5 text-xs focus:border-zinc-900 focus:outline-none"
            />
            <button
              type="submit"
              className="bg-[#111315] px-4 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800"
            >
              Registrar sección
            </button>
          </form>

          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-200 bg-white text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                <th className="w-32 px-6 py-2.5">id_seccion</th>
                <th className="px-3 py-2.5">encargado</th>
                <th className="w-48 px-6 py-2.5 text-right">Persistencia</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {secciones.map((s) => (
                <tr key={s.id_seccion} className="hover:bg-zinc-50">
                  <td className="px-6 py-2.5 font-mono font-semibold text-zinc-800">
                    SEC-{s.id_seccion}
                  </td>
                  <td className="px-3 py-2.5 font-medium text-zinc-900">{s.encargado}</td>
                  <td className="px-6 py-2.5 text-right font-mono text-[11px] text-zinc-500">
                    PostgreSQL · db_catalog
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
