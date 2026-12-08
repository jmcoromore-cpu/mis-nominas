"""
Registrar A MANO el valor total de una cuenta a día de hoy.
Pensado para Trade Republic (sin API): mira el valor de tu cartera
en la app y apúntalo aquí una vez al mes.

Uso:  python backend/registrar_valor.py
"""
import datetime as dt

from db import conectar


def main():
    con = conectar()
    cuentas = con.execute("SELECT id, nombre FROM cuentas WHERE activa=1").fetchall()
    print("Cuentas:")
    for c in cuentas:
        print(f"  [{c['id']}] {c['nombre']}")
    cuenta_id = int(input("\nID de la cuenta: "))
    valor = float(input("Valor total actual en €: ").replace(",", "."))
    fecha = input(f"Fecha [hoy {dt.date.today().isoformat()}]: ").strip() or dt.date.today().isoformat()
    con.execute(
        """INSERT INTO saldos (cuenta_id, fecha, saldo) VALUES (?,?,?)
           ON CONFLICT(cuenta_id, fecha) DO UPDATE SET saldo=excluded.saldo""",
        (cuenta_id, fecha, valor),
    )
    con.commit()
    con.close()
    print("✅ Valor guardado")


if __name__ == "__main__":
    main()
