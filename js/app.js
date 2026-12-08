import {
  fmtEUR, fmtSigned, fmtPct, fmtNum, fmtDate, shortLabel, longLabel, prettyName, calc, parseNum,
  sortNominas, makeId, tipoDesdeDescripcion, escapeHtml as h, devengos, deducciones, anioDe, round2,
} from './model.js';
import { checkNomina, avisosCambio, comparar, anteriorComparable, nivelGlobal, difTexto } from './checks.js';
import { cargar, guardar, upsert, borrar, exportarCopia, importarCopia, descargar } from './storage.js';
import { leerPdf, leerConGemini } from './readers.js';
import { descargarExcel } from './excel.js';

const db = cargar();
const ui = { draft: null, draftAvisos: [], leyendo: null, cmpA: null, cmpB: null, verIguales: false, anio: null };
const $app = document.getElementById('app');

// ---------- Iconos ----------
const ICON = {
  ok: '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#E3F4EA"/><path d="M7 12.5l3.2 3L17 9" fill="none" stroke="#1E7D4F" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  warn: '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#FDF0DC"/><path d="M12 7v6M12 16.5v.5" fill="none" stroke="#A35F00" stroke-width="2.4" stroke-linecap="round"/></svg>',
  error: '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#FDE7E5"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7" fill="none" stroke="#B42318" stroke-width="2.4" stroke-linecap="round"/></svg>',
  info: '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#E7EDFD"/><path d="M12 11v6M12 7.5v.5" fill="none" stroke="#2F5BEA" stroke-width="2.4" stroke-linecap="round"/></svg>',
  gear: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  chev: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
  trash: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  pdf: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/></svg>',
  cam: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  down: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
};
const NIVEL_CHIP = { ok: ['ok', 'Todo bien'], warn: ['warn', 'Revisar'], error: ['err', 'Error'], info: ['info', 'Info'] };

const checkHtml = (it) => `<div class="check">${ICON[it.level]}<div><b>${h(it.titulo)}</b>${it.detalle ? `<span>${h(it.detalle)}</span>` : ''}</div></div>`;
const revision = (n) => {
  const checks = checkNomina(n, db.ajustes, db.nominas);
  const { prev, avisos, resumen } = avisosCambio(n, db.nominas, db.ajustes);
  return { checks, prev, avisos, resumen, nivel: nivelGlobal([...checks, ...avisos]) };
};

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg; t.setAttribute('role', 'status');
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3200);
}

// ---------- Vistas ----------
function cabecera(titulo, sub) {
  return `<div class="top"><div>${sub ? `<div class="muted">${h(sub)}</div>` : ''}<h1>${h(titulo)}</h1></div>
  <a class="icon-btn" href="#/ajustes" aria-label="Ajustes">${ICON.gear}</a></div>`;
}

function vistaInicio() {
  const lista = sortNominas(db.nominas);
  if (!lista.length) {
    return `${cabecera('Mis nóminas', 'Hola')}
    <div class="card stack"><h2>Empieza aquí</h2>
      <p class="muted">Sube tu primera nómina en PDF, o importa la copia con tus nóminas anteriores.</p>
      <a class="btn primary" href="#/subir">Subir nómina</a>
      <button class="btn ghost" data-act="importar">Importar copia</button></div>`;
  }
  const mensuales = lista.filter((x) => x.tipo === 'mensual');
  const n = mensuales.length ? mensuales[mensuales.length - 1] : lista[lista.length - 1];
  const c = calc(n);
  const rv = revision(n);
  const otras = lista.slice(lista.indexOf(n) + 1);
  const dif = rv.resumen ? rv.resumen.cobroReal : null;
  return `${cabecera('Mis nóminas', 'Hola')}
  <a class="card dark" href="#/nomina/${encodeURIComponent(n.id)}" style="text-decoration:none">
    <div class="muted small">Última nómina · ${h(longLabel(n))}</div>
    <div class="big">${fmtEUR(c.liquido)}</div>
    <div class="muted">en el banco${c.comida ? ` + ${fmtEUR(c.comida)} en tarjeta comida` : ''}</div>
    ${dif !== null ? `<div class="chip dark ${dif < 0 ? 'neg' : ''}">${fmtSigned(dif)} que en ${h(shortLabel(rv.prev))}</div>` : ''}
  </a>
  ${otras.map((o) => `<a class="card row" href="#/nomina/${encodeURIComponent(o.id)}" style="text-decoration:none;padding:14px 18px">
    <div><div class="s">También cobraste</div><div class="n" style="font-size:15px">${h(shortLabel(o))}</div></div>
    <div class="amt">${fmtEUR(calc(o).liquido)}</div></a>`).join('')}
  <div class="card"><h2>Revisión de ${h(shortLabel(n))}</h2><div class="checks">${rv.checks.map(checkHtml).join('')}${rv.avisos.map(checkHtml).join('')}</div></div>
  ${rv.prev ? `<a class="card alert row" href="#/comparar/${encodeURIComponent(rv.prev.id)}/${encodeURIComponent(n.id)}" style="border-bottom:1.5px solid var(--warn-line);padding:14px 18px">
    <div><div class="n" style="color:#7A4700;font-size:15px">Ver qué ha cambiado</div><div class="s">${h(shortLabel(n))} comparado con ${h(shortLabel(rv.prev))}</div></div><span style="color:#7A4700">${ICON.chev}</span></a>` : ''}
  <a class="btn primary" href="#/subir">Subir nueva nómina</a>`;
}

function vistaSubir() {
  if (ui.leyendo) {
    return `${cabecera('Subir nómina')}<div class="card loading"><div class="spin"></div><div>${h(ui.leyendo)}</div></div>`;
  }
  if (ui.draft) return vistaRevisar();
  const hayKey = !!db.ajustes.geminiKey;
  return `${cabecera('Subir nómina')}
  <p class="muted">El PDF se lee aquí mismo, en tu móvil. Gratis y sin enviar nada a internet.</p>
  <div class="grid2">
    <label class="btn primary bigbtn">${ICON.pdf}Elegir PDF<input type="file" accept="application/pdf,.pdf" class="hidden" data-file="pdf"></label>
    <label class="btn ghost bigbtn" ${hayKey ? '' : 'aria-disabled="true" style="opacity:.55"'}>${ICON.cam}Foto (Gemini)<input type="file" accept="image/*" capture="environment" class="hidden" data-file="foto" ${hayKey ? '' : 'disabled'}></label>
  </div>
  ${hayKey ? '' : '<p class="muted small">Para leer fotos hace falta una clave gratuita de Gemini. Puedes ponerla en <a href="#/ajustes">Ajustes</a>.</p>'}
  <button class="btn ghost" data-act="manual">Rellenar a mano</button>
  <div class="card"><h2>Cómo funciona</h2><div class="checks">
    ${checkHtml({ level: 'info', titulo: '1. Lee la nómina', detalle: 'Saca cada concepto e importe del PDF.' })}
    ${checkHtml({ level: 'info', titulo: '2. Revisa los datos', detalle: 'Puedes corregir cualquier número antes de guardar.' })}
    ${checkHtml({ level: 'info', titulo: '3. Guarda y compara', detalle: 'Se añade como nueva columna y se revisa sola.' })}
  </div></div>`;
}

const numVal = (v) => (v === null || v === undefined ? '' : fmtNum(v).replace('−', '-'));
function campo(label, f, val, type = 'text', extra = '') {
  return `<label class="f">${h(label)}<input data-f="${f}" type="${type}" ${type === 'text' && f !== 'descripcion' ? 'inputmode="decimal"' : ''} value="${h(val ?? '')}" ${extra}></label>`;
}

function resumenDraft() {
  const d = ui.draft;
  const items = checkNomina(d, db.ajustes, db.nominas).slice(0, 3);
  const existe = db.nominas.some((n) => n.id === makeId(d) && n.id !== d._origId);
  return `${existe ? checkHtml({ level: 'warn', titulo: 'Ya tienes esta nómina guardada', detalle: 'Si guardas, se reemplaza.' }) : ''}
    ${ui.draftAvisos.map((a) => checkHtml({ level: 'warn', titulo: 'Aviso al leer', detalle: a })).join('')}
    ${items.map(checkHtml).join('')}`;
}

function vistaRevisar() {
  const d = ui.draft;
  const fila = (c, i) => `<div class="concepto">
    <input data-ci="${i}" data-cf="nombre" value="${h(c.nombre)}" aria-label="Concepto">
    <div class="linea">
      <label class="f">Tipo<select data-ci="${i}" data-cf="tipo"><option value="devengo" ${c.tipo === 'devengo' ? 'selected' : ''}>Gano</option><option value="deduccion" ${c.tipo === 'deduccion' ? 'selected' : ''}>Desc.</option></select></label>
      <label class="f">Cant.<input data-ci="${i}" data-cf="cantidad" inputmode="decimal" value="${numVal(c.cantidad)}"></label>
      <label class="f">Importe<input data-ci="${i}" data-cf="importe" inputmode="decimal" value="${numVal(c.importe)}"></label>
      <button class="del" data-act="delc" data-i="${i}" aria-label="Quitar concepto">${ICON.trash}</button>
    </div></div>`;
  return `${cabecera('Revisa los datos', 'Antes de guardar')}
  <div class="card checks" id="draft-check">${resumenDraft()}</div>
  <div class="card stack"><h2>La paga</h2>
    ${campo('Descripción', 'descripcion', d.descripcion)}
    <div class="grid2">
      <label class="f">Tipo<select data-f="tipo">
        <option value="mensual" ${d.tipo === 'mensual' ? 'selected' : ''}>Mensual</option>
        <option value="extra" ${d.tipo === 'extra' ? 'selected' : ''}>Paga extra</option>
        <option value="atrasos" ${d.tipo === 'atrasos' ? 'selected' : ''}>Atrasos</option></select></label>
      ${campo('Días', 'dias', d.dias ?? '', 'text', 'inputmode="numeric"')}
      ${campo('Desde', 'desde', d.desde, 'date')}
      ${campo('Hasta', 'hasta', d.hasta, 'date')}
    </div></div>
  <div class="card stack"><h2>Conceptos</h2>
    ${d.conceptos.map(fila).join('')}
    <button class="btn ghost" data-act="addc">Añadir concepto</button></div>
  <div class="card stack"><h2>Totales de la nómina</h2>
    <div class="grid2">
      ${campo('Total devengos', 'totalDevengos', numVal(d.totalDevengos))}
      ${campo('Total deducciones', 'totalDeducciones', numVal(d.totalDeducciones))}
      ${campo('Total líquido', 'liquido', numVal(d.liquido))}
      ${campo('% IRPF', 'tipoIRPF', numVal(d.tipoIRPF))}
      ${campo('Remuneración total', 'remuneracionTotal', numVal(d.remuneracionTotal))}
      ${campo('Prorrata pagas extra', 'prorrata', numVal(d.prorrata))}
      ${campo('Base total (SS)', 'baseTotal', numVal(d.baseTotal))}
      ${campo('Base imponible IRPF', 'baseImponible', numVal(d.baseImponible))}
      ${campo('Aportación SS empresa', 'ssEmpresa', numVal(d.ssEmpresa))}
      ${campo('Aportación AT y EP', 'atEmpresa', numVal(d.atEmpresa))}
    </div></div>
  <button class="btn dark" data-act="guardar">Todo bien, guardar</button>
  <button class="btn ghost" data-act="cancelar">Cancelar</button>`;
}

function vistaComparar(aId, bId) {
  const lista = sortNominas(db.nominas);
  if (lista.length < 2) return `${cabecera('Qué ha cambiado')}<div class="card muted">Necesitas al menos dos nóminas para comparar.</div>`;
  let b = lista.find((n) => n.id === bId) || [...lista].reverse().find((n) => n.tipo === 'mensual') || lista[lista.length - 1];
  let a = lista.find((n) => n.id === aId) || anteriorComparable(b, lista) || lista[Math.max(0, lista.indexOf(b) - 1)];
  const { filas, resumen } = comparar(a, b, db.ajustes);
  const opts = (sel) => lista.map((n) => `<option value="${h(n.id)}" ${n.id === sel.id ? 'selected' : ''}>${h(shortLabel(n))}</option>`).join('');
  const etiqueta = { nuevo: ['info', 'Nuevo'], quitado: ['warn', 'Ya no está'], cambia: null, pequeno: null, igual: null };
  const visibles = filas.filter((f) => ui.verIguales || f.estado !== 'igual');
  const filaHtml = (f) => {
    const e = etiqueta[f.estado];
    const chip = e ? `<span class="chip ${e[0]}">${e[1]}</span>`
      : f.estado === 'igual' ? '<span class="chip" style="background:#F1F2F5;color:#5B6475">Igual</span>'
      : `<span class="chip ${f.dif > 0 ? 'ok' : 'err'}">${h(difTexto(f))}</span>`;
    return `<div class="row"><div style="min-width:0"><div class="n">${h(f.nombre)}</div><div class="s">${fmtEUR(f.prev)} → ${fmtEUR(f.curr)}</div></div>${chip}</div>`;
  };
  const tile = (k, v, fmt = fmtSigned) => `<div class="tile"><div class="k">${k}</div><div class="v ${v > 0 ? 'pos' : v < 0 ? 'neg' : ''}">${v === null ? '–' : fmt(v)}</div></div>`;
  const rv = revision(b);
  return `${cabecera('Qué ha cambiado')}
  <div class="grid2">
    <label class="f">Antes<select data-cmp="a">${opts(a)}</select></label>
    <label class="f">Después<select data-cmp="b">${opts(b)}</select></label>
  </div>
  <div class="grid2">${tile('Bruto', resumen.bruto)}${tile('En el banco', resumen.liquido)}${tile('Cobro real (con tarjeta)', resumen.cobroReal)}${tile('% IRPF', resumen.irpfPts, (v) => (v > 0 ? '+' : '') + fmtNum(v) + ' pts')}</div>
  <div class="card" style="padding:6px 18px 8px">
    <div class="row"><b style="font-size:13px;color:var(--muted)">LO QUE GANAS Y TE DESCUENTAN</b>
      <button class="pill ${ui.verIguales ? 'on' : ''}" data-act="iguales">${ui.verIguales ? 'Ocultar iguales' : 'Ver todo'}</button></div>
    ${visibles.length ? visibles.map(filaHtml).join('') : '<div class="row muted">No cambia nada.</div>'}
  </div>
  <div class="card"><h2>Revisión de ${h(shortLabel(b))}</h2><div class="checks">${rv.checks.map(checkHtml).join('')}</div></div>`;
}

function grafica(lista) {
  const ms = lista.filter((n) => n.tipo === 'mensual');
  if (ms.length < 2) return '';
  const vals = ms.map((n) => calc(n).cobroReal);
  const max = Math.max(...vals), min = Math.min(...vals);
  const base = Math.max(0, Math.floor((min - (max - min) * 0.6 - 50) / 100) * 100);
  const W = 340, H = 170, pad = 18, bw = Math.min(26, (W - pad * 2) / ms.length - 6);
  const step = (W - pad * 2) / ms.length;
  const bars = ms.map((n, i) => {
    const v = vals[i];
    const bh = Math.max(4, ((v - base) / (max - base)) * (H - 40));
    const x = pad + i * step + (step - bw) / 2, y = H - 22 - bh;
    const ult = i === ms.length - 1;
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="5" fill="${ult ? '#2F5BEA' : '#B9C7F4'}"><title>${h(shortLabel(n))}: ${fmtEUR(v)}</title></rect>
      <text x="${(x + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="10" fill="#5B6475">${h(shortLabel(n).slice(0, 3))}</text>`;
  }).join('');
  return `<div class="card chart"><h2>Cobro real por mes</h2>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfica del cobro de cada mes">${bars}</svg>
    <div class="muted small">Banco + tarjeta comida · escala desde ${fmtEUR(base).replace(',00', '')}</div></div>`;
}

function vistaMeses() {
  const lista = sortNominas(db.nominas);
  const anios = [...new Set(lista.map((n) => anioDe(n)).filter(Boolean))].sort();
  const anio = ui.anio && anios.includes(ui.anio) ? ui.anio : anios[anios.length - 1];
  const delAnio = lista.filter((n) => anioDe(n) === anio);
  const tot = delAnio.reduce((s, n) => { const c = calc(n); s.dev += c.dev; s.liq += c.liquido; s.irpf += (n.conceptos.find((x) => /RETENCION|IRPF/i.test(x.nombre))?.importe || 0); return s; }, { dev: 0, liq: 0, irpf: 0 });
  const filas = [...delAnio].reverse().map((n) => {
    const rv = revision(n);
    const [cls, txt] = NIVEL_CHIP[rv.nivel];
    return `<a class="row" href="#/nomina/${encodeURIComponent(n.id)}">${ICON[rv.nivel]}<div style="flex:1;min-width:0"><div class="n">${h(shortLabel(n))}</div><div class="s"><span class="chip ${cls}" style="padding:2px 8px">${txt}</span></div></div><div class="amt">${fmtEUR(calc(n).liquido)}</div></a>`;
  }).join('');
  return `${cabecera('Mis meses')}
  ${anios.length > 1 ? `<div class="pills">${anios.map((y) => `<button class="pill ${y === anio ? 'on' : ''}" data-act="anio" data-y="${y}">${y}</button>`).join('')}</div>` : ''}
  ${lista.length ? grafica(delAnio) : '<div class="card muted">Aún no hay nóminas.</div>'}
  ${lista.length ? `<div class="grid2">
    <div class="tile"><div class="k">Bruto ${anio ?? ''}</div><div class="v" style="font-size:18px">${fmtEUR(round2(tot.dev))}</div></div>
    <div class="tile"><div class="k">Neto ${anio ?? ''}</div><div class="v" style="font-size:18px">${fmtEUR(round2(tot.liq))}</div></div></div>
  <div class="card" style="padding:4px 18px">${filas}</div>` : ''}
  <button class="btn green" data-act="excel" ${lista.length ? '' : 'disabled'}>${ICON.down}Descargar Excel</button>
  <div class="grid2"><button class="btn ghost" data-act="exportar">Guardar copia</button><button class="btn ghost" data-act="importar">Importar copia</button></div>`;
}

function vistaNomina(id) {
  const n = db.nominas.find((x) => x.id === id);
  if (!n) return `${cabecera('Nómina')}<div class="card muted">No encuentro esta nómina.</div>`;
  const c = calc(n);
  const rv = revision(n);
  const lista = (cs) => cs.map((x) => `<div class="row"><div><div class="n">${h(prettyName(x.nombre))}</div>${x.cantidad != null ? `<div class="s">${fmtNum(x.cantidad)} %</div>` : ''}</div><div class="amt">${fmtEUR(x.importe)}</div></div>`).join('');
  const dato = (k, v, f = fmtEUR) => (v == null ? '' : `<tr><td>${k}</td><td>${f(v)}</td></tr>`);
  return `${cabecera(shortLabel(n), `${fmtDate(n.desde)} – ${fmtDate(n.hasta)}${n.dias ? ` · ${n.dias} días` : ''}`)}
  <div class="card dark"><div class="muted small">${h(longLabel(n))}</div><div class="big">${fmtEUR(c.liquido)}</div>
    <div class="muted">en el banco${c.comida ? ` + ${fmtEUR(c.comida)} en tarjeta comida` : ''} · bruto ${fmtEUR(c.dev)}</div></div>
  <div class="card"><h2>Revisión</h2><div class="checks">${rv.checks.map(checkHtml).join('')}${rv.avisos.map(checkHtml).join('')}</div></div>
  ${rv.prev ? `<a class="btn ghost" href="#/comparar/${encodeURIComponent(rv.prev.id)}/${encodeURIComponent(n.id)}">Comparar con ${h(shortLabel(rv.prev))}</a>` : ''}
  <div class="card" style="padding:8px 18px"><h2 style="margin-top:8px">Lo que ganas</h2>${lista(devengos(n))}</div>
  <div class="card" style="padding:8px 18px"><h2 style="margin-top:8px">Lo que te descuentan</h2>${lista(deducciones(n))}</div>
  <div class="card"><h2>Bases</h2><table class="mini">
    ${dato('% IRPF', n.tipoIRPF, fmtPct)}${dato('Base imponible IRPF', n.baseImponible)}${dato('Remuneración total', n.remuneracionTotal)}
    ${dato('Prorrata pagas extra', n.prorrata)}${dato('Base de cotización SS', n.baseTotal)}
    ${dato('SS que paga la empresa', n.ssEmpresa)}${dato('AT y EP empresa', n.atEmpresa)}</table></div>
  <div class="grid2"><button class="btn ghost" data-act="editar" data-id="${h(n.id)}">Editar</button><button class="btn danger" data-act="borrar" data-id="${h(n.id)}">Borrar</button></div>`;
}

function vistaAjustes() {
  const a = db.ajustes;
  const anios = Object.keys(a.tablas).sort();
  return `${cabecera('Ajustes')}
  <div class="card stack"><h2>Tu convenio</h2>
    <label class="f">Nombre<input data-aj="convenio" value="${h(a.convenio)}"></label>
    ${anios.map((y) => `<div class="grid2">
      <label class="f">Salario base ${y}<input data-tabla="${y}" data-k="salarioBase" inputmode="decimal" value="${numVal(a.tablas[y].salarioBase)}"></label>
      <label class="f">Plus asistencia ${y}<input data-tabla="${y}" data-k="plusAsistencia" inputmode="decimal" value="${numVal(a.tablas[y].plusAsistencia)}"></label></div>`).join('')}
    <button class="btn ghost" data-act="addanio">Añadir año ${Number(anios[anios.length - 1] || 2026) + 1}</button>
    <p class="muted small">Valores mensuales de la tabla salarial de tu categoría. Se usan para avisarte si cobras menos.</p></div>
  <div class="card stack"><h2>Avisos</h2>
    <label class="f">Avisar si un importe cambia más de (€)<input data-aj="umbralCambio" inputmode="decimal" value="${numVal(a.umbralCambio)}"></label></div>
  <div class="card stack"><h2>Lo que te descuentan de Seguridad Social (%)</h2>
    <div class="grid2">
      <label class="f">Contingencias comunes<input data-tipo="ss" inputmode="decimal" value="${numVal(a.tipos.ss)}"></label>
      <label class="f">Formación + desempleo<input data-tipo="fp" inputmode="decimal" value="${numVal(a.tipos.fp)}"></label>
      ${Object.keys(a.tipos.mei).sort().map((y) => `<label class="f">MEI ${y}<input data-mei="${y}" inputmode="decimal" value="${numVal(a.tipos.mei[y])}"></label>`).join('')}
    </div></div>
  <div class="card stack"><h2>Leer fotos con Gemini (opcional)</h2>
    <p class="muted small">Gratis con una clave de Google AI Studio. Solo se guarda en este móvil. Ojo: con el plan gratuito Google puede usar lo que envías para mejorar sus modelos.</p>
    <label class="f">Clave de API<input data-aj="geminiKey" type="password" autocomplete="off" value="${h(a.geminiKey)}"></label>
    <label class="f">Modelo<input data-aj="geminiModel" value="${h(a.geminiModel)}"></label></div>
  <div class="card stack"><h2>Copia de seguridad</h2>
    <p class="muted small">Tus nóminas solo están en este navegador. Guarda una copia de vez en cuando.</p>
    <div class="grid2"><button class="btn ghost" data-act="exportar">Guardar copia</button><button class="btn ghost" data-act="importar">Importar copia</button></div>
    <button class="btn danger" data-act="borrartodo">Borrar todas las nóminas</button></div>`;
}

// ---------- Router ----------
function ruta() {
  const p = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  return { v: p[0] || 'inicio', a: p[1], b: p[2] };
}
function render() {
  const r = ruta();
  let html;
  switch (r.v) {
    case 'subir': html = vistaSubir(); break;
    case 'comparar': html = vistaComparar(r.a, r.b); break;
    case 'meses': html = vistaMeses(); break;
    case 'nomina': html = vistaNomina(r.a); break;
    case 'ajustes': html = vistaAjustes(); break;
    default: html = vistaInicio();
  }
  $app.innerHTML = html;
  const tab = { inicio: 'inicio', subir: 'subir', comparar: 'comparar', meses: 'meses', nomina: 'meses', ajustes: '' }[r.v] ?? 'inicio';
  document.querySelectorAll('nav.tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
}
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });

// ---------- Acciones ----------
function nuevoBorrador() {
  return { descripcion: '', tipo: 'mensual', desde: '', hasta: '', dias: null, conceptos: [{ nombre: '', tipo: 'devengo', cantidad: null, importe: 0 }],
    totalDevengos: null, totalDeducciones: null, liquido: null, remuneracionTotal: null, prorrata: null, baseTotal: null, baseImponible: null, tipoIRPF: null, ssEmpresa: null, atEmpresa: null };
}

async function leer(file, modo) {
  ui.leyendo = modo === 'pdf' ? 'Leyendo el PDF…' : 'Gemini está leyendo la foto…';
  render();
  try {
    let res = modo === 'pdf' ? await leerPdf(file) : await leerConGemini(file, db.ajustes.geminiKey, db.ajustes.geminiModel);
    if (!res.nomina && db.ajustes.geminiKey && modo === 'pdf') {
      ui.leyendo = 'El PDF no tiene texto. Probando con Gemini…'; render();
      res = await leerConGemini(file, db.ajustes.geminiKey, db.ajustes.geminiModel);
    }
    ui.draft = res.nomina || nuevoBorrador();
    delete ui.draft._irpfCaja;
    ui.draftAvisos = res.avisos || [];
  } catch (e) {
    ui.draft = null; ui.draftAvisos = [];
    toast(e.message || 'No he podido leer el archivo.');
  }
  ui.leyendo = null;
  render();
}

function leerCampo(el) {
  const d = ui.draft;
  if (el.dataset.f) {
    const f = el.dataset.f;
    if (['descripcion', 'tipo', 'desde', 'hasta'].includes(f)) d[f] = el.value;
    else d[f] = parseNum(el.value);
  } else if (el.dataset.ci !== undefined) {
    const c = d.conceptos[Number(el.dataset.ci)];
    const f = el.dataset.cf;
    c[f] = f === 'nombre' || f === 'tipo' ? el.value : parseNum(el.value);
    if (f === 'importe' && c.importe === null) c.importe = 0;
  }
}

$app.addEventListener('input', (e) => {
  const el = e.target;
  if (ui.draft && (el.dataset.f || el.dataset.ci !== undefined)) {
    leerCampo(el);
    const box = document.getElementById('draft-check');
    if (box) box.innerHTML = resumenDraft();
    return;
  }
  const a = db.ajustes;
  if (el.dataset.aj) { a[el.dataset.aj] = el.dataset.aj === 'umbralCambio' ? (parseNum(el.value) ?? 5) : el.value.trim(); guardar(db); }
  if (el.dataset.tabla) { a.tablas[el.dataset.tabla][el.dataset.k] = parseNum(el.value); guardar(db); }
  if (el.dataset.tipo) { a.tipos[el.dataset.tipo] = parseNum(el.value); guardar(db); }
  if (el.dataset.mei) { a.tipos.mei[el.dataset.mei] = parseNum(el.value); guardar(db); }
});

$app.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.file && el.files?.[0]) { leer(el.files[0], el.dataset.file); return; }
  if (el.dataset.cmp) {
    const sel = document.querySelectorAll('[data-cmp]');
    location.hash = `#/comparar/${encodeURIComponent(sel[0].value)}/${encodeURIComponent(sel[1].value)}`;
  }
});

function elegirArchivo(accept) {
  return new Promise((ok) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = accept;
    i.onchange = () => ok(i.files?.[0] || null);
    i.click();
  });
}

$app.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act;
  if (act === 'manual') { ui.draft = nuevoBorrador(); ui.draftAvisos = []; render(); }
  if (act === 'addc') { ui.draft.conceptos.push({ nombre: '', tipo: 'devengo', cantidad: null, importe: 0 }); render(); }
  if (act === 'delc') { ui.draft.conceptos.splice(Number(b.dataset.i), 1); render(); }
  if (act === 'cancelar') { ui.draft = null; ui.draftAvisos = []; render(); }
  if (act === 'guardar') {
    const d = ui.draft;
    if (!d.descripcion || !d.hasta) { toast('Falta la descripción o la fecha "hasta".'); return; }
    d.conceptos = d.conceptos.filter((c) => c.nombre.trim());
    const origen = d._origId;
    delete d._origId;
    d.id = makeId(d);
    if (origen && origen !== d.id) borrar(db, origen);
    upsert(db, d);
    ui.draft = null; ui.draftAvisos = [];
    toast('Nómina guardada');
    location.hash = `#/nomina/${encodeURIComponent(d.id)}`;
  }
  if (act === 'editar') {
    const n = db.nominas.find((x) => x.id === b.dataset.id);
    ui.draft = structuredClone(n); ui.draftAvisos = [];
    ui.draft._origId = n.id; // si cambias fecha o descripción, sustituye a la anterior
    location.hash = '#/subir';
  }
  if (act === 'borrar') {
    if (confirm('¿Borrar esta nómina? No se puede deshacer (salvo que tengas una copia).')) { borrar(db, b.dataset.id); location.hash = '#/meses'; }
  }
  if (act === 'iguales') { ui.verIguales = !ui.verIguales; render(); }
  if (act === 'anio') { ui.anio = Number(b.dataset.y); render(); }
  if (act === 'excel') {
    try { descargar(await descargarExcel(db.nominas, db.ajustes), `Nominas ${new Date().toISOString().slice(0, 10)}.xlsx`); }
    catch (err) { toast(err.message); }
  }
  if (act === 'exportar') descargar(exportarCopia(db), `Copia mis nominas ${new Date().toISOString().slice(0, 10)}.json`);
  if (act === 'importar') {
    const f = await elegirArchivo('application/json,.json');
    if (!f) return;
    try { const r = importarCopia(db, await f.text()); toast(`Importadas ${r.total} nóminas (${r.nuevas} nuevas)`); render(); }
    catch (err) { toast(err.message); }
  }
  if (act === 'addanio') {
    const ys = Object.keys(db.ajustes.tablas).sort();
    const ult = ys[ys.length - 1];
    db.ajustes.tablas[String(Number(ult || 2026) + 1)] = { ...(db.ajustes.tablas[ult] || {}) };
    db.ajustes.tipos.mei[String(Number(ult || 2026) + 1)] = db.ajustes.tipos.mei[ult] ?? 0.15;
    guardar(db); render();
  }
  if (act === 'borrartodo') {
    if (confirm('¿Borrar TODAS las nóminas de este móvil? Guarda antes una copia.')) { db.nominas = []; guardar(db); render(); }
  }
});

render();
