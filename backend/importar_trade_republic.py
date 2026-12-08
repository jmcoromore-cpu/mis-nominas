"""
Importa el CSV exportado desde la app de Trade Republic.

Uso:  python backend/importar_trade_republic.py ruta/al/archivo.csv

Trade Republic no tiene API oficial: exporta el CSV desde la app
(Perfil → Actividad → exportar) una vez al mes y pásalo por aquí.

NOTA: el formato del CSV puede variar según versión/idioma de la app.
Este script intenta detectar las columnas automáticamente; si falla,
ajusta el diccionario COLUMNAS de abajo a las cabeceras de tu archivo.
"""
import csv
import datetime as dt
import hashlib
import sys

from db import conectar

# Posibles nombres de columna → campo interno. Amplía si tu CSV usa otros.
COLUMNAS = {
    "fecha":    ["date", "fecha", "booking date", "datum"],
    "concepto": ["description", "descripción", "descripcion", "note", "tipo", "type"],
    "importe":  ["value", "amount", "importe", "valor", "betrag"],
}


def detectar(cabeceras: list[str], candidatos: list[str]) -> str | None:
    bajas = [c.lower().strip() for c in cabeceras]
    for cand in candidatos:
        for i, c in enumerate(bajas):
            if cand in c:
                return cabeceras[i]
    return None


def parsear_importe(texto: str) -> float:
    t = texto.replace("€", "").replace(" ", "").strip()
    # formato europeo 1.234,56 → 1234.56
    if "," in t and (t.rfind(",") > t.rfind(".")):
        t = t.replace(".", "").replace(",", ".")
    return float(t)


def parsear_fecha(texto: str) -> str:
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d.%m.%Y", "%d-%m-%Y"):
        try:
            return dt.datetime.strptime(texto.strip()[:10], fmt).date().isoformat()
        except ValueError:
            continue
    raise ValueError(f"No entiendo la fecha: {texto}")


def importar(ruta_csv: str):
    con = conectar()
    fila = con.execute("SELECT id FROM cuentas WHERE nombre='Trade Republic'").fetchone()
    if fila:
        cuenta_id = fila["id"]
    else:
        cur = con.execute(
            "INSERT INTO cuentas (nombre, tipo, identification_hash) "
            "VALUES ('Trade Republic','inversion','trade_republic')"
        )
        cuenta_id = cur.lastrowid

    with open(ruta_csv, encoding="utf-8-sig") as f:
        muestra = f.read(2048)
        f.seek(0)
        delimitador = ";" if muestra.count(";") > muestra.count(",") else ","
        lector = csv.DictReader(f, delimiter=delimitador)
        cabeceras = lector.fieldnames or []
        col = {campo: detectar(cabeceras, cands) for campo, cands in COLUMNAS.items()}
        faltan = [k for k, v in col.items() if v is None]
        if faltan:
            print(f"❌ No encuentro estas columnas en el CSV: {faltan}")
            print(f"   Cabeceras del archivo: {cabeceras}")
            print("   → Edita el diccionario COLUMNAS de este script.")
            return

        nuevos, ultimo_saldo_fecha = 0, None
        for linea in lector:
            try:
                fecha = parsear_fecha(linea[col["fecha"]])
                importe = parsear_importe(linea[col["importe"]])
            except (ValueError, KeyError):
                continue
            concepto = (linea.get(col["concepto"]) or "").strip() or "(Trade Republic)"
            id_ext = hashlib.sha256(f"{fecha}|{concepto}|{importe}".encode()).hexdigest()
            cur = con.execute(
                """INSERT OR IGNORE INTO movimientos
                   (cuenta_id, id_externo, fecha, concepto, importe) VALUES (?,?,?,?,?)""",
                (cuenta_id, id_ext, fecha, concepto, importe),
            )
            nuevos += cur.rowcount
            ultimo_saldo_fecha = max(ultimo_saldo_fecha or fecha, fecha)

    con.commit()
    con.close()
    print(f"✅ {nuevos} movimientos importados de Trade Republic")
    print("Ahora categoriza:  python backend/categorizador.py")
    print("Y actualiza el valor de la cartera a mano con:")
    print("  python backend/registrar_valor.py   (valor total que ves en la app de TR)")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Uso: python backend/importar_trade_republic.py ruta/al/archivo.csv")
    else:
        importar(sys.argv[1])
