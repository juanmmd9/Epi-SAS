const ID_FORMATO = "mtre045-formato-impresion";

// Alto útil de la carta con el encabezado y el pie de Chrome.
// El formato corto se agranda y el largo se reduce, para que las
// firmas queden al final de esa misma hoja.
const ANCHO_IMPRESION_PX = 7.5 * 96;
const ALTO_IMPRESION_PX = 9.05 * 96;
const ESCALA_MAX = 1.28;

function ajustarMtre045AUnaHoja(hoja: HTMLElement): void {
  hoja.style.setProperty("zoom", "1", "important");
  hoja.style.setProperty("width", `${ANCHO_IMPRESION_PX}px`, "important");
  hoja.style.setProperty("max-width", "none", "important");
  hoja.style.setProperty("height", "auto", "important");
  const alto = hoja.scrollHeight;
  if (alto < 40) return;
  const escala = Math.min(ESCALA_MAX, (ALTO_IMPRESION_PX - 8) / alto);
  if (Math.abs(escala - 1) < 0.02) return;
  hoja.style.setProperty("zoom", escala.toFixed(3), "important");
  hoja.style.setProperty("width", `${ANCHO_IMPRESION_PX / escala}px`, "important");
}

function limpiarAjusteMtre045(hoja: HTMLElement | null): void {
  if (!hoja) return;
  hoja.style.removeProperty("zoom");
  hoja.style.removeProperty("width");
  hoja.style.removeProperty("max-width");
  hoja.style.removeProperty("height");
}

function imprimirEnLaMismaVentana(): void {
  const hoja = document.getElementById(ID_FORMATO);
  const limpiar = () => {
    limpiarAjusteMtre045(hoja);
    document.body.classList.remove("imprimiendo-formato");
    window.removeEventListener("afterprint", limpiar);
  };

  document.body.classList.add("imprimiendo-formato");
  if (hoja) ajustarMtre045AUnaHoja(hoja);
  window.addEventListener("afterprint", limpiar);
  window.setTimeout(limpiar, 60_000);
  window.print();
}

/**
 * Imprime el formato en una ventana limpia.
 * Imprimir la app completa deja la hoja en blanco: el menú y el alto de
 * pantalla se comen el formato MT-RE-045.
 */
export function imprimirFormatoHtml(idFormato = ID_FORMATO): void {
  const nodo = document.getElementById(idFormato);
  if (!nodo) {
    throw new Error("No se encontró la vista previa del formato para imprimir.");
  }

  const ventana = window.open("", "_blank", "width=980,height=1200");
  if (!ventana) {
    imprimirEnLaMismaVentana();
    return;
  }

  const doc = ventana.document;
  doc.open();
  doc.write(
    `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><base href="${document.baseURI}"><title>MT-RE-045</title></head><body></body></html>`,
  );
  doc.close();

  document.querySelectorAll('link[rel="stylesheet"], style').forEach((el) => {
    doc.head.appendChild(el.cloneNode(true));
  });

  const extra = doc.createElement("style");
  const idSeguro = idFormato.replace(/[^a-zA-Z0-9_-]/g, "");
  const esMtre045 = idFormato === ID_FORMATO;
  extra.textContent = esMtre045
    ? `
    @page { size: letter portrait; margin: 12mm 10mm; }
    html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; color: #111 !important; }
    #${idSeguro}, #${idSeguro} * { visibility: visible !important; }
    #${idSeguro} {
      display: block !important;
      background: #fff !important;
      color: #111 !important;
      max-height: none !important;
      overflow: visible !important;
    }
  `
    : `
    @page { size: letter portrait; margin: 10mm; }
    html, body { margin: 0; padding: 8mm; background: #fff !important; color: #111 !important; }
    #${idSeguro}, #${idSeguro} * { visibility: visible !important; }
    #${idSeguro} {
      display: block !important;
      background: #fff !important;
      color: #111 !important;
      max-height: none !important;
      overflow: visible !important;
    }
  `;
  doc.head.appendChild(extra);

  if (document.body.classList.contains("imprimiendo-hoja-vida")) {
    doc.body.classList.add("imprimiendo-hoja-vida");
  }
  doc.body.classList.add("imprimiendo-formato");
  doc.title = idFormato === ID_FORMATO ? "MT-RE-045" : document.title;
  doc.body.appendChild(nodo.cloneNode(true));

  let yaImprimio = false;
  const lanzar = () => {
    if (yaImprimio) return;
    yaImprimio = true;
    if (esMtre045) {
      const hoja = doc.getElementById(idSeguro);
      if (hoja) ajustarMtre045AUnaHoja(hoja);
    }
    ventana.focus();
    ventana.print();
  };
  ventana.addEventListener("afterprint", () => {
    ventana.close();
  });

  const imagenes = Array.from(doc.images).filter((img) => !img.complete);
  if (imagenes.length === 0) {
    ventana.setTimeout(lanzar, 300);
    return;
  }
  let pendientes = imagenes.length;
  const unaLista = () => {
    pendientes -= 1;
    if (pendientes <= 0) ventana.setTimeout(lanzar, 150);
  };
  imagenes.forEach((img) => {
    img.addEventListener("load", unaLista);
    img.addEventListener("error", unaLista);
  });
  ventana.setTimeout(lanzar, 1500);
}

export { ID_FORMATO };
