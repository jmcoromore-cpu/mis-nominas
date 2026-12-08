// Lectores: PDF (gratis, en el propio móvil) y Gemini (opcional, para fotos).
import { parseNominaItems } from './parse-core.js';
import { parseNum, tipoDesdeDescripcion } from './model.js';

const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.min.mjs';
const PDFJS_WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.worker.min.mjs';
let pdfjsLib = null;

export async function leerPdf(file) {
  if (!pdfjsLib) {
    pdfjsLib = await import(PDFJS);
    pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
  }
  const doc = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  const page = await doc.getPage(1);
  const content = await page.getTextContent();
  const items = content.items.map((it) => ({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width }));
  if (items.filter((i) => i.str.trim()).length < 10) {
    return { nomina: null, avisos: ['Este PDF no tiene texto (parece una foto escaneada). Usa Gemini o rellénala a mano.'] };
  }
  const res = parseNominaItems(items);
  if (doc.numPages > 1) res.avisos.push(`El PDF tiene ${doc.numPages} páginas; solo he leído la primera.`);
  return res;
}

const PROMPT = `Eres un lector de nóminas españolas. Extrae los datos de esta nómina y responde SOLO con JSON con esta forma:
{"descripcion": "OCTUBRE 2026" (texto de 'Descripción de la paga', tal cual),
 "desde": "AAAA-MM-DD", "hasta": "AAAA-MM-DD" (periodo de liquidación), "dias": número,
 "conceptos": [{"nombre": texto tal cual, "tipo": "devengo" o "deduccion", "cantidad": número o null (la columna Cantidad, p. ej. 14,66), "importe": número}],
 "totalDevengos": número, "totalDeducciones": número (negativo), "liquido": número,
 "remuneracionTotal": número o null, "prorrata": número o null, "baseTotal": número o null,
 "baseImponible": número o null, "tipoIRPF": número o null, "ssEmpresa": número o null, "atEmpresa": número o null}
Reglas: usa punto decimal en el JSON. Los importes de descuentos van en negativo, como en la nómina. No incluyas las líneas de título ("--SALARIO BASE--", "--COMPLEMENTOS SALARIALES--") ni las líneas de TOTAL como conceptos. Los conceptos que aparecen tras "A.-TOTAL DEVENGOS" son deducciones. En fotos impresas los números pueden estar desplazados una línea respecto a su texto: empareja por el orden de las filas. Comprueba que la suma de conceptos cuadra con los totales.`;

export async function leerConGemini(file, apiKey, modelo = 'gemini-2.5-flash') {
  if (!apiKey) throw new Error('Falta la clave de Gemini (ponla en Ajustes).');
  const b64 = await new Promise((ok, ko) => {
    const fr = new FileReader();
    fr.onload = () => ok(String(fr.result).split(',')[1]);
    fr.onerror = ko;
    fr.readAsDataURL(file);
  });
  const mime = file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      contents: [{ parts: [{ text: PROMPT }, { inline_data: { mime_type: mime, data: b64 } }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0 },
    }),
  });
  if (!resp.ok) {
    const t = await resp.text();
    throw new Error(`Gemini respondió ${resp.status}. ${resp.status === 429 ? 'Has llegado al límite gratuito; espera un rato.' : t.slice(0, 200)}`);
  }
  const data = await resp.json();
  const texto = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  let j;
  try { j = JSON.parse(texto.replace(/^```json|```$/g, '').trim()); } catch (e) { throw new Error('Gemini no devolvió datos legibles. Prueba otra vez o con mejor luz.'); }
  const num = (v) => (v === null || v === undefined ? null : parseNum(v));
  const nomina = {
    descripcion: String(j.descripcion || '').toUpperCase(),
    desde: j.desde || null, hasta: j.hasta || null, dias: num(j.dias),
    conceptos: (j.conceptos || []).map((c) => ({
      nombre: String(c.nombre || ''), tipo: c.tipo === 'deduccion' ? 'deduccion' : 'devengo',
      cantidad: num(c.cantidad), importe: num(c.importe) ?? 0,
    })),
    totalDevengos: num(j.totalDevengos), totalDeducciones: num(j.totalDeducciones), liquido: num(j.liquido),
    remuneracionTotal: num(j.remuneracionTotal), prorrata: num(j.prorrata), baseTotal: num(j.baseTotal),
    baseImponible: num(j.baseImponible), tipoIRPF: num(j.tipoIRPF),
    ssEmpresa: num(j.ssEmpresa), atEmpresa: num(j.atEmpresa), origen: 'gemini',
  };
  nomina.tipo = tipoDesdeDescripcion(nomina.descripcion);
  return { nomina, avisos: ['Leída con Gemini: revisa los números antes de guardar.'] };
}
