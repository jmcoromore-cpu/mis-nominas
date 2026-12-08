"""
API de Mis Finanzas (FastAPI). Sirve también la web app (frontend/).

Arrancar:  python run.py   →  http://localhost:8000
"""
import datetime as dt
from pathlib import Path

from fastapi import FastAPI, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from db import conectar, crear_base_de_datos

RAIZ = Path(__file__).resolve().parent.parent
FRONTEND = RAIZ / "frontend"

app = FastAPI(title="Mis Finanzas")
crear_base_de_datos()


def mes_actual() -> str:
    return dt.date.today().strftime("%Y-%m")


# ------------------------------------------------------------------ Patrimonio

@app.get("/api/patrimonio")
def patrimonio():
    """Último saldo conocido de cada cuenta activa + total."""
    con = conectar()
    filas = con.execute("""
        SELECT c.id, c.nombre, c.tipo, s.saldo, s.fecha
        FROM cuentas c
        JOIN saldos s ON s.cuenta_id = c.id
        WHERE c.activa = 1
          AND s.fecha = (SELECT MAX(fecha) FROM saldos WHERE cuenta_id = c.id)
        ORDER BY s.saldo DESC
    """).fetchall()
    con.close()
    cuentas = [dict(f) for f in filas]
    return {"total": round(sum(c["saldo"] for c in cuentas), 2), "cuentas": cuentas}


@app.get("/api/evolucion")
def evolucion():
    """Patrimonio total por mes (último saldo de cada cuenta en ese mes)."""
    con = conectar()
    filas = con.execute("""
        WITH ult AS (
            SELECT cuenta_id, SUBSTR(fecha,1,7) AS mes, saldo, fecha,
                   ROW_NUMBER() OVER (PARTITION BY cuenta_id, SUBSTR(fecha,1,7)
                                      ORDER BY fecha DESC) AS rn
            FROM saldos
        )
        SELECT mes, ROUND(SUM(saldo),2) AS total
        FROM ult WHERE rn = 1
        GROUP BY mes ORDER BY mes
    """).fetchall()
    con.close()
    return [dict(f) for f in filas]


# ------------------------------------------------------------- Flujo del mes

@app.get("/api/resumen")
def resumen(mes: str = Query(default=None)):
    """Ingresos, gastos, traspasos y ahorro del mes (traspasos excluidos del flujo)."""
    mes = mes or mes_actual()
    con = conectar()
    fila = con.execute("""
        SELECT
          ROUND(SUM(CASE WHEN cat.tipo='ingreso' THEN m.importe ELSE 0 END),2) AS ingresos,
          ROUND(SUM(CASE WHEN cat.tipo='gasto'   THEN -m.importe ELSE 0 END),2) AS gastos,
          ROUND(SUM(CASE WHEN cat.tipo='traspaso' AND m.importe<0 THEN -m.importe ELSE 0 END),2) AS traspasos_salida,
          ROUND(SUM(CASE WHEN cat.tipo='traspaso' AND m.importe>0 THEN m.importe ELSE 0 END),2) AS traspasos_entrada
        FROM movimientos m
        JOIN categorias cat ON cat.id = m.categoria_id
        WHERE SUBSTR(m.fecha,1,7) = ?
    """, (mes,)).fetchone()
    con.close()
    d = {k: (fila[k] or 0.0) for k in fila.keys()}
    d["mes"] = mes
    d["ahorro"] = round(d["ingresos"] - d["gastos"], 2)
    return d


@app.get("/api/gastos")
def gastos_por_categoria(mes: str = Query(default=None)):
    mes = mes or mes_actual()
    con = conectar()
    filas = con.execute("""
        SELECT cat.nombre, cat.color, cat.icono, ROUND(SUM(-m.importe),2) AS total,
               COUNT(*) AS num
        FROM movimientos m
        JOIN categorias cat ON cat.id = m.categoria_id
        WHERE cat.tipo='gasto' AND m.importe < 0 AND SUBSTR(m.fecha,1,7)=?
        GROUP BY cat.id ORDER BY total DESC
    """, (mes,)).fetchall()
    con.close()
    return [dict(f) for f in filas]


@app.get("/api/ingresos")
def ingresos_por_categoria(mes: str = Query(default=None)):
    mes = mes or mes_actual()
    con = conectar()
    filas = con.execute("""
        SELECT cat.nombre, cat.color, cat.icono, ROUND(SUM(m.importe),2) AS total,
               COUNT(*) AS num
        FROM movimientos m
        JOIN categorias cat ON cat.id = m.categoria_id
        WHERE cat.tipo='ingreso' AND m.importe > 0 AND SUBSTR(m.fecha,1,7)=?
        GROUP BY cat.id ORDER BY total DESC
    """, (mes,)).fetchall()
    con.close()
    return [dict(f) for f in filas]


@app.get("/api/movimientos")
def movimientos(mes: str = Query(default=None), limite: int = 300):
    mes = mes or mes_actual()
    con = conectar()
    filas = con.execute("""
        SELECT m.id, m.fecha, m.concepto, m.importe,
               cat.nombre AS categoria, cat.color, cat.icono, cat.tipo AS tipo_categoria,
               c.nombre AS cuenta
        FROM movimientos m
        LEFT JOIN categorias cat ON cat.id = m.categoria_id
        JOIN cuentas c ON c.id = m.cuenta_id
        WHERE SUBSTR(m.fecha,1,7)=?
        ORDER BY m.fecha DESC, m.id DESC LIMIT ?
    """, (mes, limite)).fetchall()
    con.close()
    return [dict(f) for f in filas]


@app.get("/api/meses")
def meses_disponibles():
    con = conectar()
    filas = con.execute("""
        SELECT DISTINCT SUBSTR(fecha,1,7) AS mes FROM movimientos
        UNION SELECT DISTINCT SUBSTR(fecha,1,7) FROM saldos
        ORDER BY mes DESC
    """).fetchall()
    con.close()
    meses = [f["mes"] for f in filas if f["mes"]]
    return meses or [mes_actual()]


# ----------------------------------------------------------------- Inversiones

@app.get("/api/inversiones")
def inversiones():
    """
    Por cada cuenta de inversión/cripto:
    valor actual, aportado neto, ganancia (€ y %) y evolución mensual del valor.
    """
    con = conectar()
    cuentas = con.execute(
        "SELECT * FROM cuentas WHERE tipo IN ('inversion','cripto') AND activa=1"
    ).fetchall()
    resultado = []
    for c in cuentas:
        ult = con.execute(
            "SELECT saldo, fecha FROM saldos WHERE cuenta_id=? ORDER BY fecha DESC LIMIT 1",
            (c["id"],),
        ).fetchone()
        aportado = con.execute(
            "SELECT COALESCE(SUM(importe),0) AS t FROM aportaciones WHERE cuenta_id=?",
            (c["id"],),
        ).fetchone()["t"]
        valor = ult["saldo"] if ult else 0.0
        ganancia = round(valor - aportado, 2)
        rentabilidad = round(ganancia / aportado * 100, 2) if aportado > 0 else None
        historico = con.execute("""
            WITH ult AS (
                SELECT SUBSTR(fecha,1,7) AS mes, saldo,
                       ROW_NUMBER() OVER (PARTITION BY SUBSTR(fecha,1,7)
                                          ORDER BY fecha DESC) rn
                FROM saldos WHERE cuenta_id=?
            ) SELECT mes, saldo FROM ult WHERE rn=1 ORDER BY mes
        """, (c["id"],)).fetchall()
        resultado.append({
            "id": c["id"], "nombre": c["nombre"], "tipo": c["tipo"],
            "valor": round(valor, 2), "aportado": round(aportado, 2),
            "ganancia": ganancia, "rentabilidad_pct": rentabilidad,
            "ultima_actualizacion": ult["fecha"] if ult else None,
            "evolucion": [dict(h) for h in historico],
        })
    con.close()
    return resultado


# ------------------------------------------------------------------- Frontend

@app.get("/")
def raiz():
    return FileResponse(FRONTEND / "index.html")


app.mount("/", StaticFiles(directory=FRONTEND), name="frontend")
