"""
Categorización con IA de movimientos "ambiguos" (los que cayeron en
'Otros gastos' / 'Otros ingresos' porque ninguna regla de palabra clave
los reconoció — p. ej. "LA MAFIA SE SIENTA A LA MESA").

Uso:  python backend/categorizador_ia.py

Qué hace:
  1. Coge los movimientos sin categorizar de forma fiable (Otros gastos/ingresos)
  2. Le pregunta a Claude, en un único lote, la categoría más probable de cada uno
  3. Actualiza esos movimientos
  4. Añade una regla nueva por palabra clave → la próxima vez ya no hace falta IA

Requiere una API key de Anthropic en config.json → app.anthropic_api_key
(se obtiene en https://console.anthropic.com, es distinta de tu cuenta de Claude.ai)
"""
import json
import re

import requests

from config import cargar_config
from db import conectar

MODELO = "claude-haiku-4-5-20251001"  # rápido y barato, de sobra para clasificar texto corto


def _api_key() -> str:
    clave = cargar_config().get("app", {}).get("anthropic_api_key", "")
    if not clave:
        raise RuntimeError(
            "Falta 'anthropic_api_key' en config.json → bloque 'app'. "
            "Sácala en https://console.anthropic.com"
        )
    return clave


def _movimientos_ambiguos(con) -> list[dict]:
    """Movimientos categorizados como 'Otros gastos'/'Otros ingresos', con concepto único."""
    filas = con.execute("""
        SELECT m.id, m.concepto, m.importe
        FROM movimientos m
        JOIN categorias cat ON cat.id = m.categoria_id
        WHERE cat.nombre IN ('Otros gastos', 'Otros ingresos')
    """).fetchall()
    return [dict(f) for f in filas]


def _categorias_candidatas(con, importe_positivo: bool) -> list[str]:
    tipo = "ingreso" if importe_positivo else "gasto"
    filas = con.execute(
        "SELECT nombre FROM categorias WHERE tipo IN (?, 'traspaso') ORDER BY nombre", (tipo,)
    ).fetchall()
    return [f["nombre"] for f in filas]


def _preguntar_a_claude(conceptos: list[str], categorias: list[str]) -> dict[str, str]:
    """
    Envía todos los conceptos únicos en una sola llamada y pide un JSON
    {concepto: categoria}. Devuelve dict vacío si algo falla.
    """
    lista_categorias = ", ".join(categorias)
    lista_conceptos = "\n".join(f"- {c}" for c in conceptos)
    prompt = (
        f"Eres un clasificador de movimientos bancarios españoles. "
        f"Para cada concepto de la lista, indica a qué categoría pertenece, "
        f"eligiendo SOLO una de estas categorías exactas: {lista_categorias}.\n\n"
        f"Conceptos a clasificar:\n{lista_conceptos}\n\n"
        f"Responde ÚNICAMENTE con un JSON válido, sin texto adicional, con este formato: "
        f'{{"concepto exacto": "categoria exacta", ...}}. '
        f"Usa exactamente el mismo texto de concepto que te he dado como clave."
    )
    r = requests.post(
        "https://api.anthropic.com/v1/messages",
        headers={
            "x-api-key": _api_key(),
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
        },
        json={
            "model": MODELO,
            "max_tokens": 2000,
            "messages": [{"role": "user", "content": prompt}],
        },
        timeout=60,
    )
    r.raise_for_status()
    texto = r.json()["content"][0]["text"].strip()
    texto = re.sub(r"^```(json)?|```$", "", texto.strip(), flags=re.MULTILINE).strip()
    return json.loads(texto)


def _palabra_clave_de(concepto: str) -> str:
    """
    Extrae una palabra clave razonable de un concepto para guardar como regla.
    Usa el nombre comercial (quita números largos, referencias, fechas...).
    """
    limpio = re.sub(r"\b\d{4,}\b", "", concepto)          # quita referencias largas
    limpio = re.sub(r"\s{2,}", " ", limpio).strip().lower()
    palabras = limpio.split()
    # nos quedamos con las 2-3 primeras palabras "con sentido" (>2 letras)
    significativas = [p for p in palabras if len(p) > 2][:3]
    return " ".join(significativas) if significativas else limpio[:20]


def categorizar_con_ia():
    con = conectar()
    pendientes = _movimientos_ambiguos(con)
    if not pendientes:
        print("✅ No hay movimientos ambiguos pendientes de categorizar con IA.")
        con.close()
        return

    conceptos_unicos = sorted({m["concepto"] for m in pendientes})
    print(f"🔎 {len(conceptos_unicos)} conceptos distintos para preguntar a la IA...")

    # Separamos ingresos y gastos porque las categorías candidatas son distintas
    categorias_gasto = _categorias_candidatas(con, importe_positivo=False)
    categorias_ingreso = _categorias_candidatas(con, importe_positivo=True)

    conceptos_gasto = sorted({m["concepto"] for m in pendientes if m["importe"] < 0})
    conceptos_ingreso = sorted({m["concepto"] for m in pendientes if m["importe"] > 0})

    resultado: dict[str, str] = {}
    if conceptos_gasto:
        resultado.update(_preguntar_a_claude(conceptos_gasto, categorias_gasto))
    if conceptos_ingreso:
        resultado.update(_preguntar_a_claude(conceptos_ingreso, categorias_ingreso))

    actualizados, reglas_nuevas = 0, 0
    for concepto, nombre_cat in resultado.items():
        fila_cat = con.execute("SELECT id FROM categorias WHERE nombre=?", (nombre_cat,)).fetchone()
        if not fila_cat:
            print(f"  ⚠️  La IA propuso una categoría inexistente para '{concepto}': {nombre_cat} (se ignora)")
            continue

        # Actualiza todos los movimientos con ese concepto exacto
        cur = con.execute(
            "UPDATE movimientos SET categoria_id=? WHERE concepto=? "
            "AND categoria_id IN (SELECT id FROM categorias WHERE nombre IN ('Otros gastos','Otros ingresos'))",
            (fila_cat["id"], concepto),
        )
        actualizados += cur.rowcount

        # Aprende: crea una regla por palabra clave si no existe ya una igual
        clave = _palabra_clave_de(concepto)
        ya_existe = con.execute("SELECT 1 FROM reglas WHERE palabra_clave=?", (clave,)).fetchone()
        if not ya_existe and clave:
            con.execute(
                "INSERT INTO reglas (palabra_clave, categoria_id) VALUES (?,?)",
                (clave, fila_cat["id"]),
            )
            reglas_nuevas += 1
        print(f"  🏷️  '{concepto}' → {nombre_cat}")

    con.commit()
    con.close()
    print(f"\n✅ {actualizados} movimientos recategorizados · {reglas_nuevas} reglas nuevas aprendidas")


if __name__ == "__main__":
    categorizar_con_ia()