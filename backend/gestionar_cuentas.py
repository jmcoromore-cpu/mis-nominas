"""
Pequeña utilidad para ver y ajustar tus cuentas:
- renombrar (ej. "Imagin · CUENTA CORRIENTE" → "Imagin")
- cambiar tipo: 'banco' | 'inversion' | 'cripto'
  (MyInvestor debería ser 'inversion' para que aparezca en la pestaña Inversiones)
- activar/desactivar

Uso:  python backend/gestionar_cuentas.py
"""
from db import conectar


def main():
    con = conectar()
    while True:
        print("\n--- Cuentas ---")
        for c in con.execute("SELECT * FROM cuentas").fetchall():
            estado = "activa" if c["activa"] else "INACTIVA"
            print(f"  [{c['id']}] {c['nombre']}  · tipo={c['tipo']} · {estado}")
        print("\nAcciones: [r]enombrar  [t]ipo  [a]ctivar/desactivar  [s]alir")
        accion = input("> ").strip().lower()
        if accion == "s":
            break
        if accion not in ("r", "t", "a"):
            continue
        cid = int(input("ID de la cuenta: "))
        if accion == "r":
            nuevo = input("Nuevo nombre: ").strip()
            con.execute("UPDATE cuentas SET nombre=? WHERE id=?", (nuevo, cid))
        elif accion == "t":
            nuevo = input("Nuevo tipo (banco/inversion/cripto): ").strip()
            if nuevo in ("banco", "inversion", "cripto"):
                con.execute("UPDATE cuentas SET tipo=? WHERE id=?", (nuevo, cid))
        elif accion == "a":
            con.execute("UPDATE cuentas SET activa = 1-activa WHERE id=?", (cid,))
        con.commit()
    con.close()


if __name__ == "__main__":
    main()
