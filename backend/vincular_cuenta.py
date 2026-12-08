"""
Vincular una cuenta bancaria (Imagin, MyInvestor...) vía Enable Banking.

Uso:  python backend/vincular_cuenta.py
Flujo:
  1. Elige el banco de la lista
  2. Se abre una URL: inicia sesión en tu banco y autoriza
  3. Copia el parámetro ?code=... de la URL final y pégalo aquí
  4. Las cuentas quedan guardadas en la base de datos
"""
import datetime as dt
import webbrowser

import enable_banking_client as eb
from db import conectar, crear_base_de_datos


def elegir_banco() -> str:
    bancos = eb.listar_bancos()
    print("\nBancos disponibles:")
    for i, b in enumerate(bancos):
        print(f"  [{i}] {b['name']}")
    idx = int(input("\nNúmero del banco a vincular: "))
    return bancos[idx]["name"]


def main():
    crear_base_de_datos()  # por si es la primera vez
    nombre_banco = elegir_banco()

    print(f"\n→ Iniciando autorización con {nombre_banco}...")
    auth = eb.iniciar_autorizacion(nombre_banco)
    url = auth["url"]
    print("\nAbre esta URL en tu navegador (se intentará abrir sola):\n")
    print(url)
    try:
        webbrowser.open(url)
    except Exception:
        pass

    print(
        "\nCuando termines de autorizar, el navegador te llevará a una URL del tipo:\n"
        "  https://enablebanking.com/auth_redirect?code=XXXX&state=...\n"
    )
    codigo = input("Pega aquí el valor de 'code': ").strip()

    sesion = eb.crear_sesion(codigo)
    session_id = sesion["session_id"]
    expira = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(days=90)).date().isoformat()

    con = conectar()
    for cuenta in sesion.get("accounts", []):
        h = eb.hash_estable_de_cuenta(cuenta)
        uid = cuenta.get("uid")
        producto = cuenta.get("product") or cuenta.get("name") or nombre_banco
        existente = con.execute(
            "SELECT id FROM cuentas WHERE identification_hash=?", (h,)
        ).fetchone()
        if existente:
            con.execute(
                "UPDATE cuentas SET session_id=?, account_uid=?, session_expira=?, activa=1 WHERE id=?",
                (session_id, uid, expira, existente["id"]),
            )
            print(f"  🔁 Cuenta ya conocida, sesión renovada: {producto}")
        else:
            con.execute(
                """INSERT INTO cuentas (nombre, tipo, identification_hash, session_id,
                   account_uid, session_expira) VALUES (?,?,?,?,?,?)""",
                (f"{nombre_banco} · {producto}", "banco", h, session_id, uid, expira),
            )
            print(f"  ✅ Cuenta nueva guardada: {nombre_banco} · {producto}")
    con.commit()
    con.close()
    print("\nListo. Siguiente paso:  python backend/sincronizar_bancos.py")
    print("Consejo: si es MyInvestor, cambia su 'tipo' a 'inversion' con:")
    print("  python backend/gestionar_cuentas.py")


if __name__ == "__main__":
    main()
