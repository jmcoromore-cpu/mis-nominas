"""
Sincroniza saldos y movimientos de todas las cuentas vinculadas por Enable Banking.

Uso:  python backend/sincronizar_bancos.py
Ejecútalo cuando quieras actualizar datos (p. ej. una vez a la semana).
"""
import datetime as dt

import enable_banking_client as eb
from categorizador import cargar_reglas, categorizar
from db import conectar

DIAS_HISTORICO = 85  # margen bajo el límite típico de 90 días de los bancos


def sincronizar():
    con = conectar()
    cuentas = con.execute(
        "SELECT * FROM cuentas WHERE activa=1 AND account_uid IS NOT NULL"
    ).fetchall()
    if not cuentas:
        print("No hay cuentas vinculadas. Ejecuta antes: python backend/vincular_cuenta.py")
        return

    hoy = dt.date.today().isoformat()
    desde = (dt.date.today() - dt.timedelta(days=DIAS_HISTORICO)).isoformat()
    reglas = cargar_reglas(con)

    for c in cuentas:
        print(f"\n▶ {c['nombre']}")

        # Aviso de caducidad de la autorización
        if c["session_expira"] and c["session_expira"] <= hoy:
            print("  ⚠️ La autorización ha caducado. Renueva con vincular_cuenta.py")
            continue

        # --- Saldo del día
        try:
            saldo = eb.saldo_principal(c["account_uid"])
        except Exception as e:
            print(f"  ❌ Error pidiendo saldo: {e}")
            continue
        if saldo is not None:
            con.execute(
                """INSERT INTO saldos (cuenta_id, fecha, saldo) VALUES (?,?,?)
                   ON CONFLICT(cuenta_id, fecha) DO UPDATE SET saldo=excluded.saldo""",
                (c["id"], hoy, saldo),
            )
            print(f"  💰 Saldo: {saldo:,.2f} €")

        # --- Movimientos
        try:
            movs = eb.obtener_movimientos(c["account_uid"], desde=desde, hasta=hoy)
        except Exception as e:
            print(f"  ❌ Error pidiendo movimientos: {e}")
            continue
        nuevos = 0
        for m in movs:
            n = eb.normalizar_movimiento(m)
            cat = categorizar(con, n["concepto"], n["importe"], reglas)
            cur = con.execute(
                """INSERT OR IGNORE INTO movimientos
                   (cuenta_id, id_externo, fecha, concepto, importe, categoria_id)
                   VALUES (?,?,?,?,?,?)""",
                (c["id"], n["id_externo"], n["fecha"], n["concepto"], n["importe"], cat),
            )
            nuevos += cur.rowcount
        print(f"  📄 Movimientos nuevos: {nuevos} (de {len(movs)} recibidos)")

    con.commit()
    con.close()
    print("\n✅ Sincronización completada")


if __name__ == "__main__":
    sincronizar()
