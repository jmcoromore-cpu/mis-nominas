# Mis nóminas

Una app web sencilla para revisar tus nóminas desde el móvil:

- Subes la nómina en **PDF** y se lee aquí mismo, en tu móvil (gratis y sin enviar nada a internet).
- Opcional: subes una **foto** y la lee **Gemini** (clave gratuita de Google).
- Antes de guardar puedes **corregir** cualquier dato.
- Revisa cada nómina: que las cuentas cuadren, el IRPF, la Seguridad Social y que cumpla las tablas del convenio.
- Te avisa de lo que **cambia** respecto al mes anterior: conceptos nuevos, conceptos que desaparecen e importes que suben o bajan.
- Descarga un **Excel** con todas las nóminas en una tabla, con el líquido al final.

## Privacidad

Las nóminas se guardan **solo en el navegador de tu móvil**. En GitHub solo está el código: no hay ninguna nómina en el repositorio.
Por eso es importante **guardar una copia** de vez en cuando (Meses › Guardar copia). Así podrás recuperarlas si cambias de móvil o borras los datos del navegador.

## Publicarla en GitHub Pages (una sola vez)

1. Entra en github.com › **New repository**. Ponle de nombre `mis-nominas` y márcalo como **Public**. GitHub Pages gratis necesita que el repositorio sea público, pero en él solo va el código, no tus nóminas.
2. En el repositorio nuevo, pulsa **Add file › Upload files**. Arrastra **el contenido** de esta carpeta (`index.html`, `css`, `js`, los iconos, etc.) y pulsa **Commit changes**.
3. Ve a **Settings › Pages**. En *Branch* elige `main` y la carpeta `/ (root)`, y pulsa **Save**.
4. Espera 1-2 minutos. Tu enlace será `https://TU-USUARIO.github.io/mis-nominas/`.
5. En el móvil, abre el enlace y añádelo a la pantalla de inicio:
   - **iPhone (Safari):** Compartir › Añadir a pantalla de inicio.
   - **Android (Chrome):** menú ⋮ › Añadir a pantalla de inicio.

## Primera vez en el móvil

1. Abre la app y pulsa **Importar copia**.
2. Elige el archivo `Copia mis nominas 2026.json`, que tiene tus nóminas ya cargadas. No lo subas a GitHub.

## Leer fotos con Gemini (opcional)

1. Entra en https://aistudio.google.com/apikey con tu cuenta de Google y crea una clave.
2. En la app, ve a **Ajustes** (la rueda) y pega la clave.

El plan gratuito tiene un límite diario, de sobra para unas pocas nóminas al mes. Ten en cuenta que, con el plan gratuito, Google puede usar lo que le envías para mejorar sus modelos. Si eso te preocupa, usa solo el PDF.

## Si el PDF no se lee bien

El lector está ajustado al formato de las nóminas de Elecnor. Si algo sale mal, corrígelo en la pantalla **Revisa los datos** antes de guardar. Si pasa a menudo, el archivo que hay que ajustar es `js/parse-core.js`.

## Estructura

| Archivo | Qué hace |
|---|---|
| `index.html` | La página |
| `css/styles.css` | El aspecto |
| `js/app.js` | Pantallas y botones |
| `js/parse-core.js` | Lee el texto del PDF y saca conceptos e importes |
| `js/readers.js` | Abre el PDF (pdf.js) y llama a Gemini |
| `js/checks.js` | Revisión y comparación entre nóminas |
| `js/excel.js` | Genera el Excel |
| `js/storage.js` | Guarda los datos en el móvil, copias y ajustes (tablas del convenio) |
| `js/model.js` | Utilidades: números, nombres de conceptos |

Tablas del convenio incluidas por defecto: V Convenio de Montajes de Huelva, grupo 3 nivel 1 (Técnico de organización de 1ª), BOP Huelva nº 32 del 17/02/2026. Se cambian en Ajustes.
