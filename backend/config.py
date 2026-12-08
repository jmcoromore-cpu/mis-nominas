"""
Configuración central de Mis Finanzas.
Lee config.json en la raíz del proyecto. Copia config.example.json a config.json
y rellena tus datos (NUNCA subas config.json ni la carpeta claves/ a ningún sitio).
"""
import json
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
RUTA_CONFIG = RAIZ / "config.json"
RUTA_DB = RAIZ / "data" / "finanzas.db"
CARPETA_CLAVES = RAIZ / "claves"

_VALORES_POR_DEFECTO = {
    "enable_banking": {
        "application_id": "PON_AQUI_TU_APPLICATION_ID",
        "clave_privada_pem": "claves/enable_banking.pem",
        "redirect_url": "https://enablebanking.com/auth_redirect",
        "api_url": "https://api.enablebanking.com",
        "pais": "ES"
    },
    "binance": {
        "api_key": "",
        "api_secret": "",
        "moneda_referencia": "EUR"
    },
    "app": {
        "puerto": 8000,
        "moneda": "EUR"
    }
}


def cargar_config() -> dict:
    if not RUTA_CONFIG.exists():
        raise FileNotFoundError(
            f"No existe {RUTA_CONFIG}.\n"
            "Copia config.example.json a config.json y rellena tus datos."
        )
    with open(RUTA_CONFIG, encoding="utf-8") as f:
        return json.load(f)


def crear_config_ejemplo():
    ruta = RAIZ / "config.example.json"
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(_VALORES_POR_DEFECTO, f, indent=2, ensure_ascii=False)
    return ruta


if __name__ == "__main__":
    print("Ejemplo creado en:", crear_config_ejemplo())
