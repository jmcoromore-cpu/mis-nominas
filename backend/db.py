"""
Base de datos SQLite de Mis Finanzas.
Ejecuta:  python backend/db.py   → crea data/finanzas.db con todas las tablas
Es seguro ejecutarlo varias veces: no borra datos existentes.
"""
import sqlite3
from pathlib import Path

RUTA_DB = Path(__file__).resolve().parent.parent / "data" / "finanzas.db"

ESQUEMA = """
CREATE TABLE IF NOT EXISTS cuentas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,                 -- ej: "Imagin", "MyInvestor", "Binance", "Trade Republic"
    tipo TEXT NOT NULL,                   -- 'banco' | 'inversion' | 'cripto'
    identification_hash TEXT UNIQUE,      -- identificador ESTABLE (Enable Banking)
    session_id TEXT,                      -- temporal, cambia al renovar autorización
    account_uid TEXT,                     -- temporal
    session_expira TEXT,                  -- fecha ISO de caducidad de la sesión
    moneda TEXT DEFAULT 'EUR',
    activa INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS saldos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cuenta_id INTEGER NOT NULL REFERENCES cuentas(id),
    fecha TEXT NOT NULL,                  -- 'YYYY-MM-DD'
    saldo REAL NOT NULL,
    UNIQUE(cuenta_id, fecha)              -- un saldo por cuenta y día (se sobreescribe)
);

CREATE TABLE IF NOT EXISTS categorias (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT UNIQUE NOT NULL,
    tipo TEXT NOT NULL,                   -- 'gasto' | 'ingreso' | 'traspaso'
    color TEXT DEFAULT '#8A97AB',
    icono TEXT DEFAULT '💶'
);

CREATE TABLE IF NOT EXISTS movimientos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cuenta_id INTEGER NOT NULL REFERENCES cuentas(id),
    id_externo TEXT,                      -- id de transacción del banco (evita duplicados)
    fecha TEXT NOT NULL,
    concepto TEXT,
    importe REAL NOT NULL,                -- negativo = gasto, positivo = ingreso
    categoria_id INTEGER REFERENCES categorias(id),
    UNIQUE(cuenta_id, id_externo)
);

CREATE TABLE IF NOT EXISTS reglas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    palabra_clave TEXT NOT NULL,          -- se busca en el concepto (sin distinguir mayúsculas)
    categoria_id INTEGER NOT NULL REFERENCES categorias(id)
);

-- Dinero que TÚ metes en cuentas de inversión (MyInvestor, Binance, Trade Republic).
-- Ganancia = valor actual de la cuenta - suma de aportaciones (+ retiradas en negativo).
CREATE TABLE IF NOT EXISTS aportaciones (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cuenta_id INTEGER NOT NULL REFERENCES cuentas(id),
    fecha TEXT NOT NULL,
    importe REAL NOT NULL,                -- positivo = metes dinero, negativo = retiras
    nota TEXT
);
"""

CATEGORIAS_INICIALES = [
    # (nombre, tipo, color, icono)
    ("Supermercado",     "gasto",    "#4ECDC4", "🛒"),
    ("Restaurantes",     "gasto",    "#FF9F68", "🍽️"),
    ("Transporte",       "gasto",    "#6C8AE4", "🚗"),
    ("Vivienda",         "gasto",    "#B48EAD", "🏠"),
    ("Suministros",      "gasto",    "#5FB0B7", "💡"),
    ("Suscripciones",    "gasto",    "#C678DD", "📺"),
    ("Ocio",             "gasto",    "#E4C441", "🎉"),
    ("Ropa",             "gasto",    "#E48AB8", "👕"),
    ("Salud",            "gasto",    "#98C379", "🩺"),
    ("Educación",        "gasto",    "#61AFEF", "📚"),
    ("Viajes",           "gasto",    "#56B6C2", "✈️"),
    ("Regalos",          "gasto",    "#E06C75", "🎁"),
    ("Comisiones",       "gasto",    "#7F848E", "🏦"),
    ("Otros gastos",     "gasto",    "#8A97AB", "❔"),
    ("Nómina",           "ingreso",  "#3DDC97", "💼"),
    ("Bizum recibido",   "ingreso",  "#8CE99A", "📲"),
    ("Devoluciones",     "ingreso",  "#69DB7C", "↩️"),
    ("Otros ingresos",   "ingreso",  "#40C057", "➕"),
    ("Traspaso propio",  "traspaso", "#748FFC", "🔁"),
]

REGLAS_INICIALES = [
    # (palabra_clave, nombre_categoria) — amplíalas con tus comercios habituales
    ("mercadona",      "Supermercado"),
    ("carrefour",      "Supermercado"),
    ("lidl",           "Supermercado"),
    ("aldi",           "Supermercado"),
    ("dia ",           "Supermercado"),
    ("supercor",       "Supermercado"),
    ("mcdonald",       "Restaurantes"),
    ("burger",         "Restaurantes"),
    ("glovo",          "Restaurantes"),
    ("just eat",       "Restaurantes"),
    ("telepizza",      "Restaurantes"),
    ("repsol",         "Transporte"),
    ("cepsa",          "Transporte"),
    ("gasolinera",     "Transporte"),
    ("renfe",          "Transporte"),
    ("uber",           "Transporte"),
    ("cabify",         "Transporte"),
    ("alquiler",       "Vivienda"),
    ("hipoteca",       "Vivienda"),
    ("endesa",         "Suministros"),
    ("iberdrola",      "Suministros"),
    ("naturgy",        "Suministros"),
    ("vodafone",       "Suministros"),
    ("movistar",       "Suministros"),
    ("orange",         "Suministros"),
    ("digi",           "Suministros"),
    ("netflix",        "Suscripciones"),
    ("spotify",        "Suscripciones"),
    ("hbo",            "Suscripciones"),
    ("disney",         "Suscripciones"),
    ("prime",          "Suscripciones"),
    ("farmacia",       "Salud"),
    ("comision",       "Comisiones"),
    ("comisión",       "Comisiones"),
    ("nomina",         "Nómina"),
    ("nómina",         "Nómina"),
    ("bizum de",       "Bizum recibido"),
    ("devolucion",     "Devoluciones"),
    ("devolución",     "Devoluciones"),
    ("myinvestor",     "Traspaso propio"),
    ("trade republic", "Traspaso propio"),
    ("binance",        "Traspaso propio"),
    ("traspaso",       "Traspaso propio"),
]


def conectar() -> sqlite3.Connection:
    RUTA_DB.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(RUTA_DB)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    return con


def crear_base_de_datos():
    con = conectar()
    con.executescript(ESQUEMA)
    for nombre, tipo, color, icono in CATEGORIAS_INICIALES:
        con.execute(
            "INSERT OR IGNORE INTO categorias (nombre, tipo, color, icono) VALUES (?,?,?,?)",
            (nombre, tipo, color, icono),
        )
    # Reglas: solo se insertan si la tabla está vacía (para no duplicar en re-ejecuciones)
    if con.execute("SELECT COUNT(*) FROM reglas").fetchone()[0] == 0:
        for palabra, cat in REGLAS_INICIALES:
            fila = con.execute("SELECT id FROM categorias WHERE nombre=?", (cat,)).fetchone()
            if fila:
                con.execute(
                    "INSERT INTO reglas (palabra_clave, categoria_id) VALUES (?,?)",
                    (palabra, fila["id"]),
                )
    con.commit()
    con.close()
    print(f"✅ Base de datos lista en {RUTA_DB}")


if __name__ == "__main__":
    crear_base_de_datos()
