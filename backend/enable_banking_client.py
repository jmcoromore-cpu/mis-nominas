"""
Cliente de Enable Banking (Open Banking / PSD2).
Funciones reutilizables: JWT, autorización, sesiones, saldos y movimientos.

Requisitos: pip install requests PyJWT cryptography
"""
import datetime as dt
import hashlib
import json
import uuid

import jwt  # PyJWT
import requests

from config import cargar_config, RAIZ


def _cfg():
    return cargar_config()["enable_banking"]


def generar_jwt() -> str:
    """Genera el token JWT firmado con tu clave privada RSA."""
    cfg = _cfg()
    ruta_pem = RAIZ / cfg["clave_privada_pem"]
    if not ruta_pem.exists():
        raise FileNotFoundError(
            f"No encuentro la clave privada en {ruta_pem}. "
            "Copia tu archivo .pem de Enable Banking a la carpeta claves/ "
            "y ajusta 'clave_privada_pem' en config.json."
        )
    clave_privada = ruta_pem.read_text()
    ahora = int(dt.datetime.now(dt.timezone.utc).timestamp())
    payload = {
        "iss": "enablebanking.com",
        "aud": "api.enablebanking.com",
        "iat": ahora,
        "exp": ahora + 3600,
    }
    headers = {"typ": "JWT", "alg": "RS256", "kid": cfg["application_id"]}
    return jwt.encode(payload, clave_privada, algorithm="RS256", headers=headers)


def _cabeceras() -> dict:
    return {"Authorization": f"Bearer {generar_jwt()}", "Content-Type": "application/json"}


def _get(ruta: str, params: dict | None = None) -> dict:
    cfg = _cfg()
    r = requests.get(cfg["api_url"] + ruta, headers=_cabeceras(), params=params, timeout=30)
    r.raise_for_status()
    return r.json()


def _post(ruta: str, cuerpo: dict) -> dict:
    cfg = _cfg()
    r = requests.post(cfg["api_url"] + ruta, headers=_cabeceras(), data=json.dumps(cuerpo), timeout=30)
    r.raise_for_status()
    return r.json()


# ---------------------------------------------------------------- Autorización

def listar_bancos(pais: str | None = None) -> list[dict]:
    """Lista los bancos (ASPSP) disponibles en tu país."""
    cfg = _cfg()
    datos = _get("/aspsps", params={"country": pais or cfg["pais"]})
    return datos.get("aspsps", [])


def iniciar_autorizacion(nombre_banco: str, pais: str | None = None) -> dict:
    """
    Inicia la autorización con un banco. Devuelve el dict con la 'url' que
    debes abrir en el navegador para dar tu consentimiento.
    """
    cfg = _cfg()
    validez = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(days=90)).isoformat()
    cuerpo = {
        "access": {"valid_until": validez},
        "aspsp": {"name": nombre_banco, "country": pais or cfg["pais"]},
        "state": str(uuid.uuid4()),
        "redirect_url": cfg["redirect_url"],
        "psu_type": "personal",
    }
    return _post("/auth", cuerpo)


def crear_sesion(codigo: str) -> dict:
    """
    Tras autorizar en el banco, la URL de redirección incluye ?code=...
    Pasa aquí ese código para crear la sesión. Devuelve session_id y cuentas.
    """
    return _post("/sessions", {"code": codigo})


def hash_estable_de_cuenta(cuenta: dict) -> str:
    """
    Identificador ESTABLE de una cuenta bancaria. El uid/session_id cambian al
    renovar la autorización (cada ~90-180 días); el IBAN no. Guardamos un hash
    del IBAN (o del identificador que dé el banco) para reconocer siempre la
    misma cuenta.
    """
    ident = cuenta.get("account_id") or {}
    base = ident.get("iban") or ident.get("other", {}).get("identification") or json.dumps(ident, sort_keys=True)
    return hashlib.sha256(base.encode()).hexdigest()


# ------------------------------------------------------------- Datos de cuenta

def obtener_saldos(account_uid: str) -> list[dict]:
    datos = _get(f"/accounts/{account_uid}/balances")
    return datos.get("balances", [])


def saldo_principal(account_uid: str) -> float | None:
    """Devuelve el saldo más representativo de la cuenta (prioriza el disponible)."""
    saldos = obtener_saldos(account_uid)
    if not saldos:
        return None
    prioridad = ["XPCD", "ITAV", "CLAV", "ITBD", "CLBD", "OTHR"]
    saldos_ordenados = sorted(
        saldos,
        key=lambda s: prioridad.index(s.get("balance_type", "OTHR"))
        if s.get("balance_type") in prioridad else len(prioridad),
    )
    return float(saldos_ordenados[0]["balance_amount"]["amount"])


def obtener_movimientos(account_uid: str, desde: str | None = None, hasta: str | None = None) -> list[dict]:
    """
    Descarga los movimientos de una cuenta, siguiendo la paginación.
    desde/hasta en formato 'YYYY-MM-DD'. Ojo: cada banco limita cuánto
    histórico deja consultar (habitualmente 90 días sin re-autenticación).
    """
    movimientos = []
    clave_continuacion = None
    while True:
        params = {}
        if desde:
            params["date_from"] = desde
        if hasta:
            params["date_to"] = hasta
        if clave_continuacion:
            params["continuation_key"] = clave_continuacion
        datos = _get(f"/accounts/{account_uid}/transactions", params=params)
        movimientos.extend(datos.get("transactions", []))
        clave_continuacion = datos.get("continuation_key")
        if not clave_continuacion:
            break
    return movimientos


def normalizar_movimiento(mov: dict) -> dict:
    """Convierte un movimiento de Enable Banking a nuestro formato interno."""
    importe = float(mov["transaction_amount"]["amount"])
    if mov.get("credit_debit_indicator") == "DBIT":
        importe = -abs(importe)
    else:
        importe = abs(importe)
    concepto = " ".join(mov.get("remittance_information") or []) or \
        (mov.get("creditor", {}) or {}).get("name") or \
        (mov.get("debtor", {}) or {}).get("name") or "(sin concepto)"
    fecha = mov.get("booking_date") or mov.get("value_date") or mov.get("transaction_date")
    id_externo = mov.get("entry_reference") or hashlib.sha256(
        json.dumps(mov, sort_keys=True, default=str).encode()
    ).hexdigest()
    return {"id_externo": id_externo, "fecha": fecha, "concepto": concepto.strip(), "importe": importe}
