"""
Registrar una APORTACIÓN a una cuenta de inversión (MyInvestor, Binance,
Trade Republic). Sirve para calcular la ganancia real:

    ganancia = valor actual de la cuenta − aportaciones netas

Uso interactivo:  python backend/registrar_aportacion.py
(usa importe negativo si RETIRAS dinero)
"""
import datetime as dt

from db import conectar


def main():
    con = conectar()
    cuentas = con.execute(
        "SELECT id, nombre, tipo FROM cuentas WHERE tipo IN ('inversion','cripto') AND activa=1"
    ).fetchall()
    if not cuentas:
        print("No hay cuentas de inversión. Crea/ajusta cuentas con gestionar_cuentas.py")
        return
    print("Cuentas de inversión:")
    for c in cuentas:
        print(f"  [{c['id']}] {c['nombre']} ({c['tipo']})")
    cuenta_id = int(input("\nID de la cuenta: "))
    importe = float(input("Importe aportado en € (negativo si retiras): ").replace(",", "."))
    fecha = input(f"Fecha [hoy {dt.date.today().isoformat()}]: ").strip() or dt.date.today().isoformat()
    nota = input("Nota (opcional): ").strip()
    con.execute(
        "INSERT INTO aportaciones (cuenta_id, fecha, importe, nota) VALUES (?,?,?,?)",
        (cuenta_id, fecha, importe, nota),
    )
    con.commit()
    con.close()
    print("✅ Aportación registrada")


if __name__ == "__main__":
    main()
