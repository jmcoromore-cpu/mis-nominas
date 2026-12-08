// Los datos se guardan SOLO en este navegador (localStorage). Nada se sube a internet.
import { makeId, sortNominas } from './model.js';

const KEY = 'misnominas.v1';

export function ajustesPorDefecto() {
  return {
    convenio: 'Montajes Huelva · Técnico organización 1ª',
    umbralCambio: 5,
    geminiKey: '',
    geminiModel: 'gemini-2.5-flash',
    // Tablas del V Convenio de Montajes de Huelva, grupo 3 nivel 1 (BOP Huelva nº 32, 17/02/2026)
    tablas: {
      '2025': { salarioBase: 1162.76, plusAsistencia: 596.74 },
      '2026': { salarioBase: 1280.78, plusAsistencia: 657.31 },
    },
    // % que paga el trabajador sobre la base de cotización
    tipos: { ss: 4.70, fp: 1.65, mei: { '2023': 0.10, '2024': 0.12, '2025': 0.13, '2026': 0.15 } },
  };
}

function conDefectos(aj = {}) {
  const d = ajustesPorDefecto();
  return {
    ...d, ...aj,
    tablas: { ...d.tablas, ...(aj.tablas || {}) },
    tipos: { ...d.tipos, ...(aj.tipos || {}), mei: { ...d.tipos.mei, ...(aj.tipos?.mei || {}) } },
  };
}

export function cargar() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && Array.isArray(d.nominas)) return { nominas: sortNominas(d.nominas), ajustes: conDefectos(d.ajustes) };
  } catch (e) { /* datos dañados: empezamos de cero */ }
  return { nominas: [], ajustes: ajustesPorDefecto() };
}

export function guardar(db) {
  db.nominas = sortNominas(db.nominas);
  localStorage.setItem(KEY, JSON.stringify(db));
}

export function upsert(db, nomina) {
  nomina.id = nomina.id || makeId(nomina);
  const i = db.nominas.findIndex((n) => n.id === nomina.id);
  if (i >= 0) db.nominas[i] = nomina; else db.nominas.push(nomina);
  guardar(db);
}

export function borrar(db, id) {
  db.nominas = db.nominas.filter((n) => n.id !== id);
  guardar(db);
}

export function exportarCopia(db) {
  // La clave de Gemini no se exporta.
  const { geminiKey, ...ajustes } = db.ajustes;
  const data = { app: 'mis-nominas', version: 1, exportado: new Date().toISOString(), ajustes, nominas: db.nominas };
  return new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
}

export function importarCopia(db, texto) {
  const data = JSON.parse(texto);
  if (!data || !Array.isArray(data.nominas)) throw new Error('El archivo no es una copia de Mis Nóminas.');
  let nuevas = 0;
  data.nominas.forEach((n) => {
    if (!n.id) n.id = makeId(n);
    if (!db.nominas.some((x) => x.id === n.id)) nuevas++;
    const i = db.nominas.findIndex((x) => x.id === n.id);
    if (i >= 0) db.nominas[i] = n; else db.nominas.push(n);
  });
  if (data.ajustes) db.ajustes = conDefectos({ ...data.ajustes, geminiKey: db.ajustes.geminiKey });
  guardar(db);
  return { total: data.nominas.length, nuevas };
}

export function descargar(blob, nombre) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
