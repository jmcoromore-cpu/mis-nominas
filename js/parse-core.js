// Convierte el texto de un PDF de nómina (con posiciones) en datos.
// Función pura: recibe [{str, x, y, w}] (y crece hacia arriba, como en PDF).
import { norm, parseNum, tipoDesdeDescripcion, round2 } from './model.js';

const MONEY = /^-?\d{1,3}(?:\.\d{3})*,\d{2}$|^-?\d+,\d{2}$/;
const INT = /^\d{1,4}$/;

function tokenizar(items) {
  const toks = [];
  for (const it of items) {
    const str = it.str || '';
    if (!str.trim()) continue;
    const len = str.length || 1;
    const re = /\S+/g;
    let m;
    const partes = [];
    while ((m = re.exec(str))) partes.push({ text: m[0], i: m.index });
    // Si el item entero es texto (sin importes), lo dejamos junto
    if (!partes.some((p) => MONEY.test(p.text))) {
      toks.push({ text: str.trim(), x: it.x, w: it.w, y: it.y, num: null });
      continue;
    }
    for (const p of partes) {
      const x = it.x + it.w * (p.i / len);
      const w = it.w * (p.text.length / len);
      toks.push({ text: p.text, x, w, y: it.y, num: MONEY.test(p.text) ? parseNum(p.text) : null });
    }
  }
  return toks;
}

function agruparLineas(toks, tol = 2.5) {
  const lines = [];
  for (const t of [...toks].sort((a, b) => b.y - a.y)) {
    let l = lines.find((L) => Math.abs(L.y - t.y) <= tol);
    if (!l) { l = { y: t.y, toks: [] }; lines.push(l); }
    l.toks.push(t);
  }
  lines.forEach((l) => { l.toks.sort((a, b) => a.x - b.x); l.text = l.toks.map((t) => t.text).join(' '); l.ntext = norm(l.text); });
  return lines.sort((a, b) => b.y - a.y);
}

const centro = (t) => t.x + t.w / 2;

// Une palabras sueltas de una misma línea en frases ("Remuneración" + "total")
function frases(lines) {
  const out = [];
  for (const l of lines) {
    let cur = null;
    for (const t of l.toks) {
      if (t.num !== null) { cur = null; continue; }
      if (cur && t.x - (cur.x + cur.w) < 8) { cur.text += ' ' + t.text; cur.w = t.x + t.w - cur.x; }
      else { cur = { text: t.text, x: t.x, w: t.w, y: l.y, num: null }; out.push(cur); }
    }
  }
  return out;
}

// Empareja etiquetas y números: por orden si hay el mismo número, si no por cercanía vertical.
function emparejar(labels, nums, maxDy = 14) {
  const res = new Map();
  if (labels.length === nums.length) { labels.forEach((l, i) => res.set(l, nums[i])); return res; }
  const usados = new Set();
  for (const l of labels) {
    let best = null;
    for (const n of nums) {
      if (usados.has(n)) continue;
      const dy = Math.abs(n.y - l.y);
      if (dy <= maxDy && (!best || dy < Math.abs(best.y - l.y))) best = n;
    }
    if (best) { usados.add(best); res.set(l, best); }
  }
  return res;
}

export function parseNominaItems(items) {
  const avisos = [];
  const toks = tokenizar(items);
  const lines = agruparLineas(toks);
  const full = lines.map((l) => l.ntext).join('\n');

  // ---- Cabecera ----
  const per = full.match(/DEL (\d{2})\/(\d{2})\/(\d{4}) AL (\d{2})\/(\d{2})\/(\d{4})/);
  const desde = per ? `${per[3]}-${per[2]}-${per[1]}` : null;
  const hasta = per ? `${per[6]}-${per[5]}-${per[4]}` : null;
  if (!per) avisos.push('No encuentro el periodo de liquidación.');
  const dm = full.match(/(EXTRA\s+[A-Z]+\s+\d{4}|DIFERENCIA\s+SALARIOS|ATRASOS[A-Z ]*|(?:ENERO|FEBRERO|MARZO|ABRIL|MAYO|JUNIO|JULIO|AGOSTO|SEPTIEMBRE|OCTUBRE|NOVIEMBRE|DICIEMBRE)\s+\d{4})/);
  const descripcion = dm ? dm[1] : '';
  if (!dm) avisos.push('No encuentro la descripción de la paga.');

  // Días: número entero debajo de la etiqueta "Días"
  let dias = null;
  const fr = frases(lines);
  const labDias = fr.find((t) => norm(t.text) === 'DIAS');
  if (labDias) {
    const cand = toks.filter((t) => INT.test(t.text) && t.y < labDias.y && labDias.y - t.y < 40 && Math.abs(centro(t) - centro(labDias)) < 40);
    cand.sort((a, b) => (labDias.y - a.y) - (labDias.y - b.y));
    if (cand[0]) dias = Number(cand[0].text);
  }

  // ---- Tabla de conceptos ----
  const hdr = lines.find((l) => /CANTIDAD/.test(l.ntext) && /IMPORTE/.test(l.ntext));
  const col = {};
  if (hdr) hdr.toks.forEach((t) => {
    const k = norm(t.text);
    ['CANTIDAD', 'PRECIO', 'IMPORTE', 'TOTAL'].forEach((c) => { if (k.includes(c)) col[c.toLowerCase()] = centro(t); });
  });
  if (!hdr) avisos.push('No encuentro la cabecera de la tabla (Cantidad / Importe / Total).');
  const finTabla = lines.find((l) => /APORTACION|REMUNERACION TOTAL/.test(l.ntext) && (!hdr || l.y < hdr.y));
  const yTop = hdr ? hdr.y : Infinity;
  const yBot = finTabla ? finTabla.y : -Infinity;
  const tabla = lines.filter((l) => l.y < yTop - 1 && l.y > yBot + 1);

  const limiteTexto = col.cantidad ? col.cantidad - 25 : Infinity;
  const columnaDe = (t) => {
    const cs = Object.entries(col).filter(([k]) => k !== 'precio');
    if (!cs.length) return 'importe';
    return cs.sort((a, b) => Math.abs(centro(t) - a[1]) - Math.abs(centro(t) - b[1]))[0][0];
  };

  const etiquetas = [];
  const nums = { cantidad: [], importe: [], total: [] };
  for (const l of tabla) {
    const txt = l.toks.filter((t) => t.num === null && t.x < limiteTexto).map((t) => t.text).join(' ')
      .replace(/\.{3,}.*$/, '').trim();
    const ntxt = norm(txt);
    if (txt && !/^[-–—_.\s]+$/.test(txt) && !/^[-–—]{1,3}\s*[A-Z ]+\s*[-–—]{1,3}$/.test(ntxt)) {
      etiquetas.push({ text: txt, y: l.y, esTotal: /TOTAL DEVENGOS|TOTAL DEDUCCIONES/.test(ntxt) });
    }
    for (const t of l.toks) if (t.num !== null) {
      const c = columnaDe(t);
      if (nums[c]) nums[c].push({ v: t.num, y: t.y });
    }
  }

  const normales = etiquetas.filter((e) => !e.esTotal);
  const totales = etiquetas.filter((e) => e.esTotal);
  const pImp = emparejar(normales, nums.importe);
  const pTot = emparejar(totales, nums.total);
  const conCantidad = normales.filter((e) => /I\.?R\.?P\.?F|SEG|MEI|F\.?P|DESEM/.test(norm(e.text)));
  const pCant = emparejar(conCantidad, nums.cantidad);

  const idxTotDev = etiquetas.findIndex((e) => /TOTAL DEVENGOS/.test(norm(e.text)));
  const conceptos = [];
  let totalDevengos = null, totalDeducciones = null;
  etiquetas.forEach((e, i) => {
    if (e.esTotal) {
      const v = pTot.get(e)?.v ?? null;
      if (/DEVENGOS/.test(norm(e.text))) totalDevengos = v; else totalDeducciones = v;
      return;
    }
    const imp = pImp.get(e);
    if (!imp) { avisos.push(`Sin importe para «${e.text}».`); return; }
    const esDed = idxTotDev >= 0 ? i > idxTotDev : /RETENCION|COT\.|DESCUENTO|DEDUCCION/.test(norm(e.text));
    conceptos.push({ nombre: e.text, tipo: esDed ? 'deduccion' : 'devengo', cantidad: pCant.get(e)?.v ?? null, importe: imp.v });
  });

  // ---- Recuadro inferior ----
  const bajoTabla = toks.filter((t) => t.y <= yBot + 2);
  const frBajo = fr.filter((t) => t.y <= yBot + 2);
  const usados = new Set();
  const etiquetaCaja = (re) => frBajo.find((t) => re.test(norm(t.text)));
  const valorBajo = (lab, maxDy = 60) => {
    if (!lab) return null;
    const x0 = lab.x - 20, x1 = lab.x + Math.max(lab.w, 50) + 30;
    const cand = bajoTabla.filter((t) => t.num !== null && !usados.has(t) && t.y < lab.y - 1 && lab.y - t.y <= maxDy && centro(t) >= x0 && centro(t) <= x1);
    cand.sort((a, b) => (lab.y - a.y) - (lab.y - b.y) || Math.abs(a.x - lab.x) - Math.abs(b.x - lab.x));
    if (!cand[0]) return null;
    usados.add(cand[0]);
    return cand[0].num;
  };
  const remuneracionTotal = valorBajo(etiquetaCaja(/REMUNERACION TOTAL/));
  const prorrata = valorBajo(etiquetaCaja(/PRORRATA/));
  const baseTotal = valorBajo(etiquetaCaja(/^BASE TOTAL/));
  valorBajo(etiquetaCaja(/^BASE A.?T/));
  const baseImponible = valorBajo(etiquetaCaja(/BASE IMPONIBLE/));
  const tipoIRPF = valorBajo(etiquetaCaja(/^TIPO$/));
  const irpf = valorBajo(etiquetaCaja(/^I\.R\.P\.F\.?$/));
  const liquido = valorBajo(etiquetaCaja(/TOTAL LIQUIDO/), 140);

  const emp = (re) => { const m = full.match(re); return m ? parseNum(m[1]) : null; };
  const ssEmpresa = emp(/APORTACION SS EMPRESA:?\s*(-?[\d.]+,\d{2})/);
  const atEmpresa = emp(/APORTACION AT Y EP EMPRESA:?\s*(-?[\d.]+,\d{2})/);

  // Si falta algo, lo deducimos
  const sumDev = round2(conceptos.filter((c) => c.tipo === 'devengo').reduce((s, c) => s + c.importe, 0));
  const sumDed = round2(conceptos.filter((c) => c.tipo === 'deduccion').reduce((s, c) => s + c.importe, 0));
  if (totalDevengos === null && conceptos.length) totalDevengos = sumDev;
  if (totalDeducciones === null && conceptos.length) totalDeducciones = sumDed;
  if (!conceptos.length) avisos.push('No he podido leer los conceptos.');
  if (liquido === null) avisos.push('No encuentro el total líquido.');

  const tipo = tipoDesdeDescripcion(descripcion);
  return {
    nomina: {
      descripcion, tipo, desde, hasta, dias, conceptos,
      totalDevengos, totalDeducciones, liquido,
      remuneracionTotal, prorrata, baseTotal, baseImponible, tipoIRPF,
      ssEmpresa, atEmpresa, origen: 'pdf',
      _irpfCaja: irpf,
    },
    avisos,
  };
}
