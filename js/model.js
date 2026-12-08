// Utilidades comunes: números, nombres de conceptos y datos derivados de una nómina.

export const MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
export const MES_CORTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export function norm(s) {
  return String(s ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase().replace(/\s+/g, ' ').trim();
}

// Distintas formas de escribir el mismo concepto -> una sola clave.
const ALIAS = {
  'EXTRAS PAGAS CONVENIO': 'OTRAS PAGAS CONVENIO',
  'RETENCION IRPF': 'RETENCION I.R.P.F.',
  'COT.TRAB.F.P. Y DESEM': 'COT.TRAB.F.P.Y DESEM',
  'COT. TRAB. SEG. SOCIAL': 'COT.TRAB.SEG.SOCIAL',
};

export function conceptKey(name) {
  let k = norm(name)
    .replace(/^["'“”]?A["'“”]\s*/, '') // marca "A" de las nóminas de atrasos
    .replace(/\.{3,}.*$/, '')          // puntos de relleno "......"
    .replace(/[^A-Z0-9/ .,()-]/g, '')
    .replace(/\s+/g, ' ').trim();
  return ALIAS[k] || k;
}

const NOMBRES = {
  'SALARIO DIAS NORMALES': 'Salario base',
  'SALARIO BASE': 'Salario base',
  'PLUS ASISTENCIA/PUNTUALIDAD': 'Plus asistencia y puntualidad',
  'PLUS CONVENIO': 'Plus convenio',
  'PLUS ACTIVIDAD': 'Plus actividad',
  'A CUENTA CONVENIO': 'A cuenta convenio',
  'OTRAS PAGAS CONVENIO': 'Otras pagas convenio',
  'PLUS ABSENTISMO': 'Plus absentismo',
  'PLUS TRANSPORTE': 'Plus transporte',
  'PAGAS EXTRAS': 'Pagas extras',
  'IMPORTE COMIDA EXENTO IRPF': 'Tarjeta comida (sin IRPF)',
  'TOTAL RETRIBUCION FLEXIBLE': 'Retribución flexible (ajuste)',
  'DEDUCCION RETRIBUCION FLEXIBLE': 'Retribución flexible (descuento)',
  'RETENCION I.R.P.F.': 'Retención IRPF',
  'COT.TRAB.SEG.SOCIAL': 'Seguridad Social',
  'DESCUENTO MEI': 'MEI',
  'COT.TRAB.F.P.Y DESEM': 'Formación y desempleo',
};

export function prettyName(nameOrKey) {
  const k = conceptKey(nameOrKey);
  if (NOMBRES[k]) return NOMBRES[k];
  const s = k.toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// "1.162,75" -> 1162.75 ; "1162.75" -> 1162.75 ; "" -> null
export function parseNum(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v).trim().replace(/\s|€|%/g, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

export function fmtNum(n, dec = 2) {
  if (n === null || n === undefined || !Number.isFinite(n)) return '–';
  const neg = n < 0;
  const [ent, frac] = Math.abs(n).toFixed(dec).split('.');
  const conPuntos = ent.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (neg ? '−' : '') + conPuntos + (dec ? ',' + frac : '');
}
export const fmtEUR = (n) => (n === null || n === undefined ? '–' : fmtNum(n) + ' €');
export const fmtSigned = (n) => (n > 0 ? '+' : '') + fmtEUR(n);
export const fmtPct = (n) => (n === null || n === undefined ? '–' : fmtNum(n) + ' %');

export function fmtDate(iso) {
  if (!iso) return '–';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function tipoDesdeDescripcion(desc) {
  const d = norm(desc);
  if (/^EXTRA|PAGA EXTRA/.test(d)) return 'extra';
  if (/DIFERENCIA|ATRASO/.test(d)) return 'atrasos';
  return 'mensual';
}

export function shortLabel(n) {
  const d = norm(n.descripcion);
  const yy = (iso) => (iso ? iso.slice(2, 4) : '');
  const mesDe = (iso) => (iso ? MES_CORTO[Number(iso.slice(5, 7)) - 1] : '');
  if (n.tipo === 'atrasos') return `Atrasos ${mesDe(n.desde)}${yy(n.desde)}–${mesDe(n.hasta)}${yy(n.hasta)}`;
  const mIdx = MESES.findIndex((m) => d.includes(m));
  const mes = mIdx >= 0 ? MES_CORTO[mIdx] : mesDe(n.hasta);
  const anio = (d.match(/\d{4}/) || [n.hasta?.slice(0, 4) || ''])[0].slice(2);
  const cap = mes.charAt(0).toUpperCase() + mes.slice(1);
  return n.tipo === 'extra' ? `Extra ${mes} ${anio}` : `${cap} ${anio}`;
}

export function longLabel(n) {
  const d = n.descripcion || '';
  const s = d.charAt(0) + d.slice(1).toLowerCase();
  return n.tipo === 'atrasos' ? `Atrasos (${fmtDate(n.desde)} – ${fmtDate(n.hasta)})` : s;
}

export function makeId(n) {
  return `${n.hasta || 'sin-fecha'}_${n.tipo}_${norm(n.descripcion).replace(/[^A-Z0-9]+/g, '-')}`.toLowerCase();
}

const ORDEN_TIPO = { mensual: 0, atrasos: 1, extra: 2 };
export function sortNominas(list) {
  return [...list].sort((a, b) =>
    (a.hasta || '').localeCompare(b.hasta || '') ||
    ORDEN_TIPO[a.tipo] - ORDEN_TIPO[b.tipo] ||
    (a.desde || '').localeCompare(b.desde || ''));
}

// ---- Datos derivados ----
const sum = (arr) => round2(arr.reduce((s, x) => s + (x || 0), 0));

export function devengos(n) { return n.conceptos.filter((c) => c.tipo === 'devengo'); }
export function deducciones(n) { return n.conceptos.filter((c) => c.tipo === 'deduccion'); }

export function find(n, re, tipo) {
  const cs = n.conceptos.filter((c) => (!tipo || c.tipo === tipo) && re.test(conceptKey(c.nombre)));
  return cs.length ? { importe: sum(cs.map((c) => c.importe)), cantidad: cs[0].cantidad ?? null } : null;
}

export const RE = {
  salarioBase: /^SALARIO/,
  asistencia: /ASISTENCIA/,
  plusConvenio: /^PLUS CONVENIO$/,
  irpf: /RETENCION|I\.?R\.?P\.?F/,
  ss: /SEG\.? ?SOCIAL/,
  mei: /\bMEI\b/,
  fp: /F\.?P\.?.*DESEM|DESEMPLEO/,
  comida: /COMIDA|RESTAURANTE|TICKET/,
};

export function calc(n) {
  const dev = sum(devengos(n).map((c) => c.importe));
  const ded = sum(deducciones(n).map((c) => c.importe));
  const comida = find(n, RE.comida, 'devengo')?.importe || 0;
  return { dev, ded, liquido: round2(dev + ded), comida, cobroReal: round2(dev + ded + comida) };
}

export function anioDe(n) { return Number((n.hasta || '').slice(0, 4)) || null; }
export function esMultiAnio(n) { return n.desde && n.hasta && n.desde.slice(0, 4) !== n.hasta.slice(0, 4); }

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
