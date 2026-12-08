/* Mis Finanzas — lógica del frontend */
"use strict";

const EUR = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" });
const fmt = (n) => EUR.format(n ?? 0);
let graficos = {};
let mesActivo = null;

Chart.defaults.color = "#8FA0BC";
Chart.defaults.font.family = "Archivo, system-ui, sans-serif";
Chart.defaults.borderColor = "rgba(34,48,82,.6)";

/* ---------------------------------------------------------- utilidades */
async function api(ruta) {
  const r = await fetch(ruta);
  if (!r.ok) throw new Error(`${ruta} → ${r.status}`);
  return r.json();
}

function destruir(id) { if (graficos[id]) { graficos[id].destroy(); delete graficos[id]; } }

function nombreMes(m) {
  const [a, mm] = m.split("-");
  const nombres = ["enero","febrero","marzo","abril","mayo","junio",
                   "julio","agosto","septiembre","octubre","noviembre","diciembre"];
  return `${nombres[+mm - 1]} ${a}`;
}

/* ---------------------------------------------------------- navegación */
document.querySelectorAll(".pestaña").forEach((b) => {
  b.addEventListener("click", () => {
    document.querySelectorAll(".pestaña").forEach((x) => x.classList.remove("activa"));
    document.querySelectorAll(".vista").forEach((x) => x.classList.remove("activa"));
    b.classList.add("activa");
    document.getElementById("vista-" + b.dataset.vista).classList.add("activa");
  });
});

/* ---------------------------------------------------------- selector de mes */
async function cargarMeses() {
  const meses = await api("/api/meses");
  const sel = document.getElementById("selector-mes");
  sel.innerHTML = meses.map((m) => `<option value="${m}">${nombreMes(m)}</option>`).join("");
  mesActivo = meses[0];
  sel.value = mesActivo;
  sel.addEventListener("change", () => { mesActivo = sel.value; cargarTodo(); });
}

/* ---------------------------------------------------------- inicio */
async function cargarInicio() {
  const p = await api("/api/patrimonio");
  document.getElementById("patrimonio-total").textContent = fmt(p.total);
  const fechas = p.cuentas.map((c) => c.fecha).sort().reverse();
  document.getElementById("patrimonio-fecha").textContent =
    fechas[0] ? `Actualizado el ${fechas[0]}` : "Sin datos aún — sincroniza tus cuentas";

  // Donut de distribución
  destruir("dist");
  const colores = ["#3DDC97", "#748FFC", "#E4C441", "#FF9F68", "#C678DD", "#56B6C2", "#E48AB8"];
  if (p.cuentas.length) {
    graficos.dist = new Chart(document.getElementById("grafico-distribucion"), {
      type: "doughnut",
      data: {
        labels: p.cuentas.map((c) => c.nombre),
        datasets: [{
          data: p.cuentas.map((c) => Math.max(c.saldo, 0)),
          backgroundColor: colores, borderWidth: 0, spacing: 3, borderRadius: 6,
        }],
      },
      options: { cutout: "72%", plugins: { legend: { display: false } } },
    });
  }
  document.getElementById("lista-cuentas").innerHTML = p.cuentas.map((c, i) => `
    <li>
      <span class="punto" style="background:${colores[i % colores.length]}"></span>
      <span class="nombre-item">
        <div class="principal">${c.nombre}</div>
        <div class="secundario">${c.tipo} · ${p.total > 0 ? ((c.saldo / p.total) * 100).toFixed(1) : 0}%</div>
      </span>
      <span class="importe">${fmt(c.saldo)}</span>
    </li>`).join("") || `<p class="vacio">Vincula tus cuentas y sincroniza para ver tu patrimonio.</p>`;

  // KPIs del mes
  const r = await api(`/api/resumen?mes=${mesActivo}`);
  document.getElementById("kpi-ingresos").textContent = fmt(r.ingresos);
  document.getElementById("kpi-gastos").textContent = fmt(r.gastos);
  const ahorro = document.getElementById("kpi-ahorro");
  ahorro.textContent = fmt(r.ahorro);
  ahorro.style.color = r.ahorro >= 0 ? "var(--acento)" : "var(--negativo)";

  // Evolución del patrimonio
  const evo = await api("/api/evolucion");
  destruir("evo");
  graficos.evo = new Chart(document.getElementById("grafico-evolucion"), {
    type: "line",
    data: {
      labels: evo.map((e) => e.mes),
      datasets: [{
        data: evo.map((e) => e.total),
        borderColor: "#3DDC97", borderWidth: 2.5, pointRadius: 3,
        pointBackgroundColor: "#3DDC97", tension: 0.35, fill: true,
        backgroundColor: (ctx) => {
          const g = ctx.chart.ctx.createLinearGradient(0, 0, 0, 200);
          g.addColorStop(0, "rgba(61,220,151,.25)");
          g.addColorStop(1, "rgba(61,220,151,0)");
          return g;
        },
      }],
    },
    options: {
      plugins: { legend: { display: false } },
      scales: {
        y: { ticks: { callback: (v) => fmt(v).replace(",00", "") } },
        x: { grid: { display: false } },
      },
    },
  });
}

/* ---------------------------------------------------------- gastos / ingresos */
async function cargarGastos() {
  const gastos = await api(`/api/gastos?mes=${mesActivo}`);
  destruir("gas");
  if (gastos.length) {
    graficos.gas = new Chart(document.getElementById("grafico-gastos"), {
      type: "doughnut",
      data: {
        labels: gastos.map((g) => g.nombre),
        datasets: [{
          data: gastos.map((g) => g.total),
          backgroundColor: gastos.map((g) => g.color),
          borderWidth: 0, spacing: 3, borderRadius: 6,
        }],
      },
      options: { cutout: "72%", plugins: { legend: { display: false } } },
    });
  }
  const totalGastos = gastos.reduce((s, g) => s + g.total, 0);
  document.getElementById("lista-gastos").innerHTML = gastos.map((g) => `
    <li>
      <span class="icono-mov">${g.icono}</span>
      <span class="nombre-item">
        <div class="principal">${g.nombre}</div>
        <div class="barra-cat"><i style="width:${(g.total / totalGastos) * 100}%;background:${g.color}"></i></div>
      </span>
      <span class="importe">${fmt(g.total)}</span>
    </li>`).join("") || `<p class="vacio">Sin gastos este mes.</p>`;

  const ingresos = await api(`/api/ingresos?mes=${mesActivo}`);
  document.getElementById("lista-ingresos").innerHTML = ingresos.map((g) => `
    <li>
      <span class="icono-mov">${g.icono}</span>
      <span class="nombre-item"><div class="principal">${g.nombre}</div>
        <div class="secundario">${g.num} movimiento${g.num > 1 ? "s" : ""}</div></span>
      <span class="importe" style="color:var(--acento)">${fmt(g.total)}</span>
    </li>`).join("") || `<p class="vacio">Sin ingresos este mes.</p>`;

  const r = await api(`/api/resumen?mes=${mesActivo}`);
  document.getElementById("traspasos-salida").textContent = fmt(r.traspasos_salida);
  document.getElementById("traspasos-entrada").textContent = fmt(r.traspasos_entrada);
}

/* ---------------------------------------------------------- movimientos */
async function cargarMovimientos() {
  const movs = await api(`/api/movimientos?mes=${mesActivo}`);
  const lista = document.getElementById("lista-movimientos");
  if (!movs.length) { lista.innerHTML = `<p class="vacio">Sin movimientos este mes.</p>`; return; }
  let html = "", diaAnterior = "";
  for (const m of movs) {
    if (m.fecha !== diaAnterior) {
      html += `<li class="separador-dia">${m.fecha}</li>`;
      diaAnterior = m.fecha;
    }
    const clase = m.tipo_categoria === "traspaso" ? "traspaso" : m.importe > 0 ? "positivo" : "negativo";
    html += `
      <li>
        <span class="icono-mov">${m.icono || "💶"}</span>
        <span class="nombre-item">
          <div class="principal">${m.concepto}</div>
          <div class="secundario">${m.categoria || "Sin categoría"} · ${m.cuenta}</div>
        </span>
        <span class="importe ${clase}">${m.importe > 0 ? "+" : ""}${fmt(m.importe)}</span>
      </li>`;
  }
  lista.innerHTML = html;
}

/* ---------------------------------------------------------- inversiones */
async function cargarInversiones() {
  const inv = await api("/api/inversiones");
  const cont = document.getElementById("contenedor-inversiones");
  Object.keys(graficos).filter((k) => k.startsWith("inv")).forEach(destruir);
  if (!inv.length) {
    cont.innerHTML = `<p class="vacio">No hay cuentas de inversión.<br>
      Marca MyInvestor como 'inversion' con gestionar_cuentas.py,<br>
      o sincroniza Binance / importa Trade Republic.</p>`;
    return;
  }
  cont.innerHTML = inv.map((c, i) => {
    const signo = c.ganancia >= 0 ? "pos" : "neg";
    const flecha = c.ganancia >= 0 ? "▲" : "▼";
    const rent = c.rentabilidad_pct !== null ? ` · ${c.rentabilidad_pct}%` : "";
    return `
    <div class="tarjeta tarjeta-inversion">
      <div class="cima"><h3>${c.nombre}</h3><span class="chip">${c.tipo}</span></div>
      <div class="valor-inversion">${fmt(c.valor)}</div>
      <div class="ganancia ${signo}">${flecha} ${fmt(Math.abs(c.ganancia))}${rent}</div>
      <div class="detalle-inversion">
        <div>Aportado<br><b>${fmt(c.aportado)}</b></div>
        <div>Actualizado<br><b>${c.ultima_actualizacion || "—"}</b></div>
      </div>
      <div class="mini-grafico"><canvas id="inv-${i}"></canvas></div>
    </div>`;
  }).join("");

  inv.forEach((c, i) => {
    if (c.evolucion.length < 2) return;
    const color = c.ganancia >= 0 ? "#3DDC97" : "#FF7A7A";
    graficos["inv" + i] = new Chart(document.getElementById("inv-" + i), {
      type: "line",
      data: {
        labels: c.evolucion.map((e) => e.mes),
        datasets: [{
          data: c.evolucion.map((e) => e.saldo),
          borderColor: color, borderWidth: 2, pointRadius: 0, tension: 0.35,
        }],
      },
      options: {
        plugins: { legend: { display: false } },
        scales: { x: { display: false }, y: { display: false } },
      },
    });
  });
}

/* ---------------------------------------------------------- arranque */
async function cargarTodo() {
  try {
    await Promise.all([cargarInicio(), cargarGastos(), cargarMovimientos(), cargarInversiones()]);
  } catch (e) {
    console.error(e);
  }
}

(async () => {
  await cargarMeses();
  await cargarTodo();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js");
})();
