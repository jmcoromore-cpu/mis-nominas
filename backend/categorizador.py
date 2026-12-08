"""
Categorización automática de movimientos por palabras clave.
- Las reglas viven en la tabla 'reglas' (palabra_clave → categoría).
- Si ninguna regla encaja: 'Otros gastos' u 'Otros ingresos' según el signo.
- Ejecutar directamente re-categoriza los movimientos sin categoría:
    python backend/categorizador.py
"""
from db import conectar


def cargar_reglas(con) -> list[tuple[str, int]]:
    filas = con.execute(
        "SELECT palabra_clave, categoria_id FROM reglas ORDER BY LENGTH(palabra_clave) DESC"
    ).fetchall()
    return [(f["palabra_clave"].lower(), f["categoria_id"]) for f in filas]


def categoria_por_defecto(con, importe: float) -> int:
    nombre = "Otros ingresos" if importe > 0 else "Otros gastos"
    return con.execute("SELECT id FROM categorias WHERE nombre=?", (nombre,)).fetchone()["id"]


def categorizar(con, concepto: str, importe: float, reglas=None) -> int:
    """Devuelve el id de categoría para un movimiento."""
    if reglas is None:
        reglas = cargar_reglas(con)
    texto = (concepto or "").lower()
    for palabra, cat_id in reglas:
        if palabra in texto:
            return cat_id
    return categoria_por_defecto(con, importe)


def recategorizar_pendientes():
    """Aplica reglas a todos los movimientos sin categoría."""
    con = conectar()
    reglas = cargar_reglas(con)
    pendientes = con.execute(
        "SELECT id, concepto, importe FROM movimientos WHERE categoria_id IS NULL"
    ).fetchall()
    for m in pendientes:
        cat = categorizar(con, m["concepto"], m["importe"], reglas)
        con.execute("UPDATE movimientos SET categoria_id=? WHERE id=?", (cat, m["id"]))
    con.commit()
    con.close()
    print(f"✅ {len(pendientes)} movimientos categorizados")


def añadir_regla(palabra: str, nombre_categoria: str):
    """Añade una regla nueva y re-categoriza. Útil para afinar mes a mes."""
    con = conectar()
    cat = con.execute("SELECT id FROM categorias WHERE nombre=?", (nombre_categoria,)).fetchone()
    if not cat:
        print(f"❌ No existe la categoría '{nombre_categoria}'")
        return
    con.execute("INSERT INTO reglas (palabra_clave, categoria_id) VALUES (?,?)",
                (palabra.lower(), cat["id"]))
    con.commit()
    con.close()
    recategorizar_pendientes()


if __name__ == "__main__":
    recategorizar_pendientes()
