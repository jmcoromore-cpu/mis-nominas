# Mis Finanzas — panel personal de patrimonio

App web instalable (PWA) para ver tu patrimonio, gastos por sector, ingresos,
traspasos e inversiones. Cuentas: Imagin, MyInvestor (Enable Banking),
Binance (API solo lectura) y Trade Republic (CSV).

## 1. Instalación (una sola vez)

```bash
pip install -r requirements.txt
python backend/db.py                  # crea data/finanzas.db
cp config.example.json config.json    # y rellena tus datos (ver README, paso 2)
```

Copia tu clave privada de Enable Banking a `claves/enable_banking.pem`.

## 2. Configurar config.json

- `enable_banking.application_id` → el Application ID de tu app en enablebanking.com
- `enable_banking.clave_privada_pem` → ruta a tu .pem (por defecto claves/enable_banking.pem)
- `binance.api_key` / `api_secret` → API key de Binance con SOLO permiso de lectura
- `app.puerto` → puerto del servidor (8000 por defecto)

⚠️ `config.json` y `claves/` están en .gitignore: nunca los subas a ningún sitio.

## 3. Vincular y sincronizar cuentas

```bash
python backend/vincular_cuenta.py       # Imagin / MyInvestor (interactivo)
python backend/sincronizar_bancos.py    # baja saldos y movimientos
python backend/binance_client.py        # valora tu cartera de Binance en EUR
python backend/importar_trade_republic.py ruta/al/export.csv
```

Utilidades:

```bash
python backend/gestionar_cuentas.py       # renombrar cuentas, cambiar tipo (MyInvestor → inversion)
python backend/registrar_aportacion.py    # anota el dinero que metes en inversiones
python backend/registrar_valor.py         # valor manual (Trade Republic)
python backend/categorizador.py           # re-categoriza movimientos pendientes
```

## 4. Arrancar la app

```bash
python run.py
```

- En el ordenador: http://localhost:8000
- En el móvil (misma WiFi): http://IP-DE-TU-ORDENADOR:8000
  - La IP la ves con `ipconfig` (Windows) o `ip a` (Linux/Mac)
- Instalar como app: abre la URL en Chrome/Safari del móvil →
  menú → "Añadir a pantalla de inicio". Se instala con icono propio.

## 5. Rutina mensual recomendada

1. `python backend/sincronizar_bancos.py`
2. `python backend/binance_client.py`
3. Exportar CSV de Trade Republic → `python backend/importar_trade_republic.py archivo.csv`
4. `python backend/registrar_valor.py` (valor de la cartera de TR)
5. Si metiste dinero en inversiones: `python backend/registrar_aportacion.py`
6. Abrir la app y revisar la pestaña Gastos; si algo quedó en "Otros gastos",
   añade una regla:  desde Python →
   `from categorizador import añadir_regla; añadir_regla("nombre comercio", "Categoría")`

## Cómo se calculan las cosas

- **Patrimonio** = suma del último saldo conocido de cada cuenta activa.
- **Gastos/Ingresos del mes** = movimientos categorizados como gasto/ingreso.
- **Traspasos** entre tus cuentas se detectan por reglas (myinvestor, binance,
  traspaso...) y NO cuentan como gasto ni ingreso.
- **Ganancia de inversiones** = valor actual − aportaciones netas registradas.
  Por eso es importante registrar cada aportación.

## Estructura

```
backend/   scripts Python y API (FastAPI)
frontend/  la web app (PWA): HTML + CSS + JS + Chart.js
data/      finanzas.db (SQLite)
claves/    tu .pem de Enable Banking (privado)
```
