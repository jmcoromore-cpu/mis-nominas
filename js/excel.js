// Excel con todas las nóminas en una tabla. Resultado (líquido) al final.
// buildWorkbook(ExcelJS, nominas, ajustes) funciona en navegador y en Node.
import {
  sortNominas, shortLabel, conceptKey, prettyName, calc, find, RE, round2, anioDe,
} from './model.js';
import { checkNomina, avisosCambio } from './checks.js';

const F = 'Arial';
const EUR = '#,##0.00 €;-#,##0.00 €;"-"';
const COL = { hdr: 'FF1F3864', sec: 'FFD9E1F2', tot: 'FFFFF2CC', esp: 'FFF2F2F2', ok: 'FFE2EFDA', res: 'FFDDEBF7' };
const L = (c) => { let s = ''; while (c > 0) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); } return s; };
const fill = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });

export function buildWorkbook(ExcelJS, nominasIn, ajustes) {
  const nominas = sortNominas(nominasIn);
  const N = nominas.length;
  const TC = N + 2;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Nóminas', { views: [{ state: 'frozen', xSplit: 1, ySplit: 4 }] });

  ws.getCell('A1').value = 'Comparativa de nóminas';
  ws.getCell('A1').font = { name: F, size: 13, bold: true };
  ws.getCell('A2').value = 'Azul = dato de la nómina · Negro = fórmula · Columnas grises = atrasos y pagas extra';
  ws.getCell('A2').font = { name: F, size: 9, italic: true, color: { argb: 'FF595959' } };

  let r = 4;
  const hdr = ws.getRow(r);
  hdr.getCell(1).value = 'Concepto';
  nominas.forEach((n, i) => { hdr.getCell(i + 2).value = shortLabel(n); });
  hdr.getCell(TC).value = 'Total';
  for (let c = 1; c <= TC; c++) {
    const cell = hdr.getCell(c);
    cell.font = { name: F, size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = fill(COL.hdr);
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  }
  hdr.height = 30;

  const R = {};
  const seccion = (t) => {
    r++;
    const row = ws.getRow(r);
    row.getCell(1).value = t;
    for (let c = 1; c <= TC; c++) row.getCell(c).fill = fill(COL.sec);
    row.getCell(1).font = { name: F, size: 10, bold: true };
  };
  // fila de datos: vals = array (null = vacío)
  const datos = (key, label, vals, { total = true, fmt = EUR } = {}) => {
    r++; R[key] = r;
    const row = ws.getRow(r);
    row.getCell(1).value = label;
    row.getCell(1).font = { name: F, size: 10 };
    vals.forEach((v, i) => {
      if (v === null || v === undefined) return;
      const cell = row.getCell(i + 2);
      cell.value = v; cell.numFmt = fmt;
      cell.font = { name: F, size: 10, color: { argb: 'FF0000FF' } };
    });
    if (total) {
      const s = round2(vals.reduce((a, v) => a + (v || 0), 0));
      const cell = row.getCell(TC);
      cell.value = { formula: `SUM(B${r}:${L(TC - 1)}${r})`, result: s };
      cell.numFmt = fmt; cell.font = { name: F, size: 10, bold: true };
    }
  };
  // fila de fórmulas: f(colLetter, i) -> [formula, result] o null
  const formula = (key, label, f, { total = true, fmt = EUR, bold = true, fillArgb = null } = {}) => {
    r++; R[key] = r;
    const row = ws.getRow(r);
    row.getCell(1).value = label;
    row.getCell(1).font = { name: F, size: 10, bold };
    let s = 0;
    nominas.forEach((n, i) => {
      const res = f(L(i + 2), i, n);
      if (!res) return;
      const cell = row.getCell(i + 2);
      cell.value = { formula: res[0], result: res[1] };
      cell.numFmt = fmt; cell.font = { name: F, size: 10, bold };
      s += res[1] || 0;
    });
    if (total) {
      const cell = row.getCell(TC);
      cell.value = { formula: `SUM(B${r}:${L(TC - 1)}${r})`, result: round2(s) };
      cell.numFmt = fmt; cell.font = { name: F, size: 10, bold };
    }
    if (fillArgb) for (let c = 1; c <= TC; c++) row.getCell(c).fill = fill(fillArgb);
  };

  // Conceptos en orden de aparición
  const listaConceptos = (tipo) => {
    const keys = [];
    nominas.forEach((n) => n.conceptos.filter((c) => c.tipo === tipo).forEach((c) => {
      const k = conceptKey(c.nombre);
      if (!keys.includes(k)) keys.push(k);
    }));
    return keys;
  };
  const valor = (n, tipo, k) => {
    const cs = n.conceptos.filter((c) => c.tipo === tipo && conceptKey(c.nombre) === k);
    return cs.length ? round2(cs.reduce((s, c) => s + c.importe, 0)) : null;
  };
  const C = nominas.map(calc);

  datos('dias', 'Días', nominas.map((n) => n.dias ?? null), { total: false, fmt: '0' });

  seccion('LO QUE GANAS (devengos)');
  const kDev = listaConceptos('devengo');
  kDev.forEach((k, j) => datos('dev' + j, prettyName(k), nominas.map((n) => valor(n, 'devengo', k))));
  const dev0 = R.dev0, devN = R['dev' + (kDev.length - 1)];
  formula('TD', 'TOTAL DEVENGOS', (c, i) => [kDev.length ? `SUM(${c}${dev0}:${c}${devN})` : '0', C[i].dev], { fillArgb: COL.tot });

  seccion('LO QUE TE DESCUENTAN (deducciones)');
  const kDed = listaConceptos('deduccion');
  kDed.forEach((k, j) => datos('ded' + j, prettyName(k), nominas.map((n) => valor(n, 'deduccion', k))));
  const ded0 = R.ded0, dedN = R['ded' + (kDed.length - 1)];
  formula('TDed', 'TOTAL DEDUCCIONES', (c, i) => [kDed.length ? `SUM(${c}${ded0}:${c}${dedN})` : '0', C[i].ded], { fillArgb: COL.tot });

  seccion('BASES Y TIPOS');
  datos('pirpf', '% IRPF', nominas.map((n) => n.tipoIRPF ?? null), { total: false, fmt: '0.00"%"' });
  datos('rem', 'Remuneración total (SS)', nominas.map((n) => n.remuneracionTotal ?? null));
  datos('pro', 'Prorrata pagas extra', nominas.map((n) => n.prorrata ?? null));
  datos('bt', 'Base de cotización SS', nominas.map((n) => n.baseTotal ?? null));
  datos('bi', 'Base imponible IRPF', nominas.map((n) => n.baseImponible ?? null));

  seccion('COMPROBACIÓN (¿cuadra la nómina?)');
  datos('tdn', 'Total devengos (según nómina)', nominas.map((n) => n.totalDevengos ?? null));
  datos('tddn', 'Total deducciones (según nómina)', nominas.map((n) => n.totalDeducciones ?? null));
  datos('liqn', 'Total líquido (según nómina)', nominas.map((n) => n.liquido ?? null));
  // LÍQUIDO calculado vive en la sección Resultado (abajo); se referencia por fórmula.
  const filaIrpf = kDed.findIndex((k) => RE.irpf.test(k));
  const filaSS = kDed.findIndex((k) => RE.ss.test(k));
  const okFmt = { bold: false, fillArgb: COL.ok };
  formula('ck1', 'Diferencia líquido (calculado − nómina)', (c, i, n) => (n.liquido == null ? null :
    [`ROUND(${c}${R.TD}+${c}${R.TDed}-${c}${R.liqn},2)`, round2(C[i].liquido - n.liquido)]), okFmt);
  formula('ck2', 'IRPF esperado (base imponible × %)', (c, i, n) => (n.baseImponible == null || n.tipoIRPF == null ? null :
    [`-ROUND(${c}${R.bi}*${c}${R.pirpf}/100,2)`, -round2(n.baseImponible * n.tipoIRPF / 100)]), { bold: false });
  formula('ck3', 'Diferencia IRPF', (c, i, n) => {
    if (n.baseImponible == null || n.tipoIRPF == null || filaIrpf < 0) return null;
    const v = valor(n, 'deduccion', kDed[filaIrpf]) || 0;
    return [`ROUND(N(${c}${R['ded' + filaIrpf]})-${c}${R.ck2},2)`, round2(v + round2(n.baseImponible * n.tipoIRPF / 100))];
  }, okFmt);
  const ss = ajustes.tipos.ss;
  formula('ck4', `SS esperada (base × ${String(ss).replace('.', ',')} %)`, (c, i, n) => (n.baseTotal == null ? null :
    [`-ROUND(${c}${R.bt}*${ss}/100,2)`, -round2(n.baseTotal * ss / 100)]), { bold: false });
  formula('ck5', 'Diferencia SS', (c, i, n) => {
    if (n.baseTotal == null || filaSS < 0) return null;
    const v = valor(n, 'deduccion', kDed[filaSS]) || 0;
    return [`ROUND(N(${c}${R['ded' + filaSS]})-${c}${R.ck4},2)`, round2(v + round2(n.baseTotal * ss / 100))];
  }, okFmt);
  formula('ck6', 'Base = remuneración + prorrata', (c, i, n) => (n.baseTotal == null || n.remuneracionTotal == null || n.prorrata == null ? null :
    [`ROUND(${c}${R.rem}+${c}${R.pro}-${c}${R.bt},2)`, round2(n.remuneracionTotal + n.prorrata - n.baseTotal)]), { ...okFmt, total: false });

  seccion('LO QUE PAGA LA EMPRESA');
  datos('sse', 'Aportación SS empresa', nominas.map((n) => n.ssEmpresa ?? null));
  datos('ate', 'Aportación AT y EP empresa', nominas.map((n) => n.atEmpresa ?? null));
  formula('coste', 'Coste total para la empresa', (c, i, n) =>
    [`${c}${R.TD}+N(${c}${R.sse})+N(${c}${R.ate})`, round2(C[i].dev + (n.ssEmpresa || 0) + (n.atEmpresa || 0))], { fillArgb: COL.tot });

  seccion('RESULTADO');
  formula('LIQ', 'LÍQUIDO (ingresado en banco)', (c, i) => [`${c}${R.TD}+${c}${R.TDed}`, C[i].liquido], { fillArgb: COL.res });
  const filaComida = kDev.findIndex((k) => RE.comida.test(k));
  formula('REAL', 'Cobro real (banco + tarjeta comida)', (c, i) =>
    [filaComida >= 0 ? `${c}${R.LIQ}+N(${c}${R['dev' + filaComida]})` : `${c}${R.LIQ}`, C[i].cobroReal], { bold: false });
  let prevIdx = null;
  const prevDe = nominas.map((n, i) => { if (n.tipo !== 'mensual') return null; const p = prevIdx; prevIdx = i; return p; });
  formula('VAR', 'Variación cobro real vs mes anterior', (c, i, n) => (n.tipo !== 'mensual' || prevDe[i] == null ? null :
    [`${c}${R.REAL}-${L(prevDe[i] + 2)}${R.REAL}`, round2(C[i].cobroReal - C[prevDe[i]].cobroReal)]), { total: false, bold: false });

  // Estilo general
  const thin = { style: 'thin', color: { argb: 'FFBFBFBF' } };
  for (let rr = 4; rr <= r; rr++) {
    const row = ws.getRow(rr);
    for (let c = 1; c <= TC; c++) {
      const cell = row.getCell(c);
      cell.border = { top: thin, bottom: thin, left: thin, right: thin };
      const n = nominas[c - 2];
      if (rr > 4 && n && n.tipo !== 'mensual' && !cell.fill) cell.fill = fill(COL.esp);
    }
  }
  ws.getColumn(1).width = 42;
  for (let c = 2; c <= TC; c++) ws.getColumn(c).width = 13;
  ws.pageSetup = { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 };

  // Hoja de revisión
  const rv = wb.addWorksheet('Revisión');
  rv.columns = [{ width: 16 }, { width: 12 }, { width: 44 }, { width: 90 }];
  rv.addRow(['Nómina', 'Estado', 'Qué', 'Detalle']).eachCell((cell) => {
    cell.font = { name: F, bold: true, color: { argb: 'FFFFFFFF' } }; cell.fill = fill(COL.hdr);
  });
  const etiqueta = { ok: 'Bien', info: 'Info', warn: 'Revisar', error: 'Error' };
  const colorNivel = { ok: 'FFE2EFDA', info: 'FFDDEBF7', warn: 'FFFFF2CC', error: 'FFF8CBAD' };
  nominas.forEach((n) => {
    const items = [...checkNomina(n, ajustes, nominas), ...avisosCambio(n, nominas, ajustes).avisos];
    items.forEach((it) => {
      const row = rv.addRow([shortLabel(n), etiqueta[it.level], it.titulo, it.detalle]);
      row.eachCell((cell) => { cell.font = { name: F, size: 10 }; cell.alignment = { wrapText: true, vertical: 'top' }; });
      row.getCell(2).fill = fill(colorNivel[it.level]);
    });
  });
  return wb;
}

export async function descargarExcel(nominas, ajustes) {
  const ExcelJS = window.ExcelJS;
  if (!ExcelJS) throw new Error('No se ha cargado la librería de Excel. Comprueba la conexión.');
  const wb = buildWorkbook(ExcelJS, nominas, ajustes);
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
