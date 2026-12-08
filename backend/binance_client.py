"""
Binance (SOLO LECTURA): descarga tus balances, los valora en EUR y guarda
el valor total como saldo del día de la cuenta 'Binance'.

Uso:  python backend/binance_client.py

IMPORTANTE: crea la API key en Binance con SOLO "Enable Reading".
Sin permisos de trading ni de retirada. Ponla en config.json.
"""
import datetime as dt
import hashlib
import hmac
import time
from urllib.parse import urlencode

import requests

from config import cargar_config
from db import conectar

BASE = "https://api.binance.com"


def _cfg():
    cfg = cargar_config()["binance"]
    if not cfg.get("api_key") or not cfg.get("api_secret"):
        raise RuntimeError("Faltan api_key/api_secret de Binance en config.json")
    return cfg


def _firmado(ruta: str, params: dict | None = None) -> dict:
    cfg = _cfg()
    params = dict(params or {})
    params["timestamp"] = int(time.time() * 1000)
    query = urlencode(params)
    firma = hmac.new(cfg["api_secret"].encode(), query.encode(), hashlib.sha256).hexdigest()
    r = requests.get(
        f"{BASE}{ruta}?{query}&signature={firma}",
        headers={"X-MBX-APIKEY": cfg["api_key"]},
        timeout=30,
    )
    r.raise_for_status()
    return r.json()


def balances() -> list[dict]:
    """Activos con cantidad > 0 en la cuenta spot (+ ahorro flexible si aparece)."""
    cuenta = _firmado("/api/v3/account")
    resultado = []
    for b in cuenta.get("balances", []):
        total = float(b["free"]) + float(b["locked"])
        if total > 0:
            resultado.append({"activo": b["asset"], "cantidad": total})
    return resultado


def precio_en_eur(activo: str, cache: dict) -> float | None:
    """Precio de un activo en EUR, probando par directo y vía USDT."""
    if activo in ("EUR",):
        return 1.0
    if activo in cache:
        return cache[activo]
    precio = None
    for simbolo, via in ((f"{activo}EUR", None), (f"{activo}USDT", "USDTEUR"), (f"{activo}USDT", "EURUSDT")):
        try:
            r = requests.get(f"{BASE}/api/v3/ticker/price", params={"symbol": simbolo}, timeout=15)
            if r.status_code != 200:
                continue
            p = float(r.json()["price"])
            if via is None:
                precio = p
            elif via == "USDTEUR":
                r2 = requests.get(f"{BASE}/api/v3/ticker/price", params={"symbol": "USDTEUR"}, timeout=15)
                if r2.status_code == 200:
                    precio = p * float(r2.json()["price"])
            else:  # EURUSDT → dividir
                r2 = requests.get(f"{BASE}/api/v3/ticker/price", params={"symbol": "EURUSDT"}, timeout=15)
                if r2.status_code == 200:
                    precio = p / float(r2.json()["price"])
            if precio:
                break
        except Exception:
            continue
    cache[activo] = precio
    return precio


def sincronizar():
    con = conectar()
    # Crea la cuenta 'Binance' si no existe
    fila = con.execute("SELECT id FROM cuentas WHERE nombre='Binance'").fetchone()
    if fila:
        cuenta_id = fila["id"]
    else:
        cur = con.execute(
            "INSERT INTO cuentas (nombre, tipo, identification_hash) VALUES ('Binance','cripto','binance')"
        )
        cuenta_id = cur.lastrowid

    print("▶ Descargando balances de Binance...")
    activos = balances()
    cache = {}
    total = 0.0
    print(f"{'Activo':<8}{'Cantidad':>16}{'Valor EUR':>14}")
    for a in activos:
        p = precio_en_eur(a["activo"], cache)
        if p is None:
            print(f"{a['activo']:<8}{a['cantidad']:>16.8f}{'  (sin precio)':>14}")
            continue
        valor = a["cantidad"] * p
        if valor < 0.5:  # ignora polvo
            continue
        total += valor
        print(f"{a['activo']:<8}{a['cantidad']:>16.8f}{valor:>14.2f}")

    hoy = dt.date.today().isoformat()
    con.execute(
        """INSERT INTO saldos (cuenta_id, fecha, saldo) VALUES (?,?,?)
           ON CONFLICT(cuenta_id, fecha) DO UPDATE SET saldo=excluded.saldo""",
        (cuenta_id, hoy, round(total, 2)),
    )
    con.commit()
    con.close()
    print(f"\n💰 Valor total Binance: {total:,.2f} € (guardado como saldo de hoy)")
    print("Recuerda registrar tus depósitos con: python backend/registrar_aportacion.py")


if __name__ == "__main__":
    sincronizar()
