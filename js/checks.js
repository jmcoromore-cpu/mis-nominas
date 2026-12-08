// Revisión automática de cada nómina y comparación entre nóminas.
import {
  calc, find, RE, round2, fmtEUR, fmtPct, fmtNum, fmtSigned, prettyName, conceptKey,
  sortNominas, anioDe, esMultiAnio, shortLabel,
} from './model.js';

const TOL = 0.03;
const r = (level, titulo, detalle = '') => ({ level, titulo, detalle });

export function checkNomina(n, ajustes, todas = []) {
  const out = [];
  const c = calc(n);

  // 1. Las cuentas cuadran
  const fallos = [];
  if (n.totalDevengos != null && Math.abs(c.dev - n.totalDevengos) > TOL)
    fallos.push(`la suma de lo que ganas da ${fmtEUR(c.dev)} y la nómina pone ${fmtEUR(n.totalDevengos)}`);
  if (n.totalDeducciones != null && Math.abs(c.ded - n.totalDeducciones) > TOL)
    fallos.push(`la suma de descuentos da ${fmtEUR(c.ded)} y la nómina pone ${fmtEUR(n.totalDeducciones)}`);
  if (n.liquido != null && Math.abs(c.liquido - n.liquido) > TOL)
    fallos.push(`bruto − descuentos da ${fmtEUR(c.liquido)} y te ingresan ${fmtEUR(n.liquido)}`);
  out.push(fallos.length
    ? r('error', 'Las cuentas no cuadran', fallos.join('; ') + '.')
    : r('ok', 'Las cuentas cuadran', 'Bruto − descuentos = lo que te ingresan'));

  // 2. IRPF
  const irpf = find(n, RE.irpf, 'deduccion');
  if (irpf && n.baseImponible != null && n.tipoIRPF != null) {
    const esperado = -round2(n.baseImponible * n.tipoIRPF / 100);
    const dif = round2(irpf.importe - esperado);
    out.push(Math.abs(dif) <= 0.05
      ? r('ok', 'IRPF bien aplicado', `${fmtPct(n.tipoIRPF)} sobre ${fmtEUR(n.baseImponible)}`)
      : r('error', 'IRPF mal calculado', `Con ${fmtPct(n.tipoIRPF)} sobre ${fmtEUR(n.baseImponible)} saldría ${fmtEUR(esperado)} y te retienen ${fmtEUR(irpf.importe)}.`));
  }

  // 3. Seguridad Social del trabajador
  const t = ajustes.tipos;
  if (n.baseTotal) {
    const errs = [];
    const comprobar = (re, pct, nombre) => {
      const f = find(n, re, 'deduccion');
      if (!f || pct == null) return;
      const esperado = -round2(n.baseTotal * pct / 100);
      if (Math.abs(f.importe - esperado) > TOL) errs.push(`${nombre}: debería ser ${fmtEUR(esperado)} y es ${fmtEUR(f.importe)}`);
    };
    comprobar(RE.ss, t.ss, `Contingencias comunes (${fmtNum(t.ss)} %)`);
    comprobar(RE.fp, t.fp, `Formación y desempleo (${fmtNum(t.fp)} %)`);
    if (!esMultiAnio(n)) comprobar(RE.mei, t.mei[String(anioDe(n))], 'MEI');
    out.push(errs.length
      ? r('error', 'Seguridad Social mal calculada', errs.join('; ') + '.')
      : r('ok', 'Seguridad Social correcta', `Calculada sobre tu base de ${fmtEUR(n.baseTotal)}`));
    if (n.remuneracionTotal != null && n.prorrata != null &&
        Math.abs(n.remuneracionTotal + n.prorrata - n.baseTotal) > TOL)
      out.push(r('warn', 'La base de cotización no cuadra', `Remuneración ${fmtEUR(n.remuneracionTotal)} + prorrata ${fmtEUR(n.prorrata)} ≠ base ${fmtEUR(n.baseTotal)}.`));
  }

  // 4. Convenio (solo nóminas mensuales completas)
  const tabla = ajustes.tablas?.[String(anioDe(n))];
  if (n.tipo === 'mensual' && tabla && (n.dias == null || n.dias >= 28)) {
    const base = find(n, RE.salarioBase, 'devengo')?.importe;
    const asis = (find(n, RE.asistencia, 'devengo') || find(n, RE.plusConvenio, 'devengo'))?.importe;
    const bajo = [];
    if (base != null && tabla.salarioBase && base < tabla.salarioBase - 0.05) bajo.push(`salario base ${fmtEUR(base)} (tabla: ${fmtEUR(tabla.salarioBase)})`);
    if (asis != null && tabla.plusAsistencia && asis < tabla.plusAsistencia - 0.05) bajo.push(`plus asistencia ${fmtEUR(asis)} (tabla: ${fmtEUR(tabla.plusAsistencia)})`);
    if (base != null) {
      if (!bajo.length) out.push(r('ok', 'Cumple las tablas del convenio', `Tablas ${anioDe(n)} · ${ajustes.convenio}`));
      else {
        const regularizada = todas.find((a) => a.tipo === 'atrasos' && a.desde <= n.desde && a.hasta >= n.hasta && a !== n);
        out.push(regularizada
          ? r('info', 'Por debajo de tablas, pero regularizado', `Pagaron ${bajo.join(' y ')}. Lo compensaron los ${shortLabel(regularizada)}.`)
          : r('warn', 'Por debajo de las tablas del convenio', `Te pagan ${bajo.join(' y ')}. Si no hay más pluses que lo compensen o atrasos pendientes, pregunta a RRHH.`));
      }
    }
  }
  if (n.tipo === 'atrasos' && esMultiAnio(n))
    out.push(r('info', 'Atrasos de varios años', 'La parte de años anteriores se declara en la renta de esos años (declaración rectificativa, sin sanción).'));
  return out;
}

// Nómina anterior comparable (mismo tipo)
export function anteriorComparable(n, todas) {
  const lista = sortNominas(todas).filter((x) => x.tipo === n.tipo);
  const i = lista.findIndex((x) => x.id === n.id);
  return i > 0 ? lista[i - 1] : null;
}

export function comparar(a, b, ajustes) {
  const umbral = ajustes.umbralCambio ?? 5;
  const mapa = new Map();
  const add = (n, lado) => n.conceptos.forEach((c) => {
    const k = conceptKey(c.nombre) + '|' + c.tipo;
    if (!mapa.has(k)) mapa.set(k, { key: k, nombre: prettyName(c.nombre), tipo: c.tipo, prev: null, curr: null });
    const e = mapa.get(k);
    e[lado] = round2((e[lado] || 0) + c.importe);
  });
  add(a, 'prev'); add(b, 'curr');
  const filas = [...mapa.values()].map((e) => {
    const dif = round2((e.curr || 0) - (e.prev || 0));
    let estado = 'igual';
    if (e.prev == null) estado = 'nuevo';
    else if (e.curr == null) estado = 'quitado';
    else if (Math.abs(dif) >= 0.01) estado = Math.abs(dif) >= umbral ? 'cambia' : 'pequeno';
    return { ...e, dif, estado };
  });
  const ca = calc(a), cb = calc(b);
  const irpfA = a.tipoIRPF, irpfB = b.tipoIRPF;
  return {
    filas: filas.sort((x, y) => (x.tipo === y.tipo ? 0 : x.tipo === 'devengo' ? -1 : 1)),
    resumen: {
      bruto: round2(cb.dev - ca.dev),
      liquido: round2(cb.liquido - ca.liquido),
      cobroReal: round2(cb.cobroReal - ca.cobroReal),
      irpfPts: irpfA != null && irpfB != null ? round2(irpfB - irpfA) : null,
    },
  };
}

// Texto llano para una diferencia: en descuentos, "te quitan X más/menos"
export function difTexto(f) {
  if (f.tipo === 'deduccion') return f.dif < 0 ? `te quitan ${fmtEUR(-f.dif)} más` : `te quitan ${fmtEUR(f.dif)} menos`;
  return fmtSigned(f.dif);
}

// Avisos de cambios respecto a la nómina anterior, en lenguaje llano
export function avisosCambio(n, todas, ajustes) {
  const prev = anteriorComparable(n, todas);
  if (!prev || n.tipo !== 'mensual') return { prev, avisos: [] };
  const { filas, resumen } = comparar(prev, n, ajustes);
  const avisos = [];
  const nuevos = filas.filter((f) => f.estado === 'nuevo');
  const quitados = filas.filter((f) => f.estado === 'quitado');
  const cambian = filas.filter((f) => f.estado === 'cambia');
  if (nuevos.length) avisos.push(r('warn', `Concepto${nuevos.length > 1 ? 's' : ''} nuevo${nuevos.length > 1 ? 's' : ''}`, nuevos.map((f) => `${f.nombre} (${fmtEUR(f.curr)})`).join(', ')));
  if (quitados.length) avisos.push(r('warn', `Ya no aparece${quitados.length > 1 ? 'n' : ''}`, quitados.map((f) => `${f.nombre} (antes ${fmtEUR(f.prev)})`).join(', ')));
  if (cambian.length) avisos.push(r('info', 'Importes que cambian', cambian.map((f) => `${f.nombre}: ${difTexto(f)}`).join(' · ')));
  if (resumen.irpfPts != null && Math.abs(resumen.irpfPts) >= 0.5)
    avisos.push(r('info', `El % de IRPF ${resumen.irpfPts > 0 ? 'sube' : 'baja'} ${fmtNum(Math.abs(resumen.irpfPts))} puntos`, `De ${fmtPct(prev.tipoIRPF)} a ${fmtPct(n.tipoIRPF)}.`));
  if (resumen.cobroReal <= -20)
    avisos.push(r('warn', `Cobras ${fmtEUR(-resumen.cobroReal)} menos que en ${shortLabel(prev)}`, 'Mira la comparación para ver de dónde sale.'));
  return { prev, avisos, resumen };
}

export function nivelGlobal(items) {
  if (items.some((x) => x.level === 'error')) return 'error';
  if (items.some((x) => x.level === 'warn')) return 'warn';
  return 'ok';
}
