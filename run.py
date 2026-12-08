"""Arranca la app.  Uso: python run.py  →  abre http://localhost:8000"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent / "backend"))

import uvicorn
from config import cargar_config

if __name__ == "__main__":
    try:
        puerto = cargar_config()["app"].get("puerto", 8000)
    except FileNotFoundError:
        puerto = 8000
        print("⚠️  Aún no existe config.json (necesario para vincular bancos),")
        print("   pero la app arranca igualmente para que puedas verla.\n")
    print(f"🌐 App disponible en:  http://localhost:{puerto}")
    print("   (desde el móvil, usa la IP de tu ordenador, ej. http://192.168.1.30:8000)\n")
    uvicorn.run("api:app", host="0.0.0.0", port=puerto, app_dir="backend")
