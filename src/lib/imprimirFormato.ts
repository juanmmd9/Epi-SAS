const ID_FORMATO = "mtre045-formato-impresion";

function imprimirEnLaMismaVentana(): void {
  const limpiar = () => {
    document.body.classList.remove("imprimiendo-formato");
    window.removeEventListener("afterprint", limpiar);
  };

  document.body.classList.add("imprimiendo-formato");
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
    @page { size: letter portrait; margin: 6mm; }
    html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; color: #111 !important; }
    #${idSeguro}, #${idSeguro} * { visibility: visible !important; }
    #${idSeguro} {
      display: block !important;
      background: #fff !important;
      color: #111 !important;
      max-height: none !important;
      overflow: visible !important;
      width: 100% !important;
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
  const ajustarAUnaHoja = () => {
    if (!esMtre045) return;
    const hoja = doc.getElementById(idSeguro);
    if (!hoja) return;
    hoja.style.setProperty("zoom", "1");
    // Carta menos 6 mm de margen por lado. El ancho se fija al de la hoja
    // impresa para medir el alto real (el de la ventana engaña el salto de línea).
    const margen = (12 / 25.4) * 96;
    const anchoUtil = 8.5 * 96 - margen;
    const altoUtil = 11 * 96 - margen;
    hoja.style.width = `${anchoUtil}px`;
    const alto = hoja.scrollHeight;
    if (alto > altoUtil - 6) {
      const escala = Math.max(0.58, (altoUtil - 6) / alto);
      hoja.style.width = `${anchoUtil / escala}px`;
      hoja.style.setProperty("zoom", escala.toFixed(3));
    }
  };
  const lanzar = () => {
    if (yaImprimio) return;
    yaImprimio = true;
    ajustarAUnaHoja();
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
