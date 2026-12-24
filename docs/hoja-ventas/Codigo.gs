/**
 * Hoja de ventas de Pitsneakers: recibe las ventas que manda la página y las escribe en la pestaña del mes.
 * Va dentro de la hoja "FENIX PITSNEAKERS": Extensiones → Apps Script → pegar este archivo → Implementar → Nueva implementación
 * → Aplicación web → Ejecutar como: yo → Quién tiene acceso: Cualquier persona. El enlace que sale (termina en /exec) se pega
 * en el panel: Pedidos web → Hoja de ventas.
 *
 * Qué hace con cada venta:
 *  - Si el pedido (columna PEDIDO) ya está en la pestaña: solo llena las casillas VACÍAS del comprador (correo, nombre, celular,
 *    cédula, talla, ciudad) y pone DESPACHADO en SI cuando ya salió. Nunca toca consignante, consignar, pago ni totales.
 *  - Si no está: la agrega encima de la fila TOTALES, con las fórmulas de 4X1000 y TOTAL, y vuelve a armar las sumas.
 */
var COLS = 25; // A..Y
var C = { CORREO: 1, CIUDAD: 12, CONSIGNADO: 13, CONSIGNAR: 14, X4: 15, IVA: 16, TOTAL: 17, PAGO: 18, DESPACHADO: 19, PEDIDO: 21 };
var SOLO_SI_VACIA = [1, 2, 3, 4, 5, 11, 12]; // correo, nombre, apellido, celular, cédula, talla, ciudad

function doPost(e) {
  var out;
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);
    var body = JSON.parse(e.postData.contents);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (body.prueba) {
      out = { ok: true, hoja: ss.getName() };
    } else {
      var recibidas = [];
      var ventas = body.ventas || [];
      for (var i = 0; i < ventas.length; i++) {
        var v = ventas[i];
        if (!v || !/^[A-ZÑ]+ \d{4}$/.test(String(v.pestana)) || !/^PITS-[A-Z0-9]{4,12}$/.test(String(v.pedido)) || !v.celdas || v.celdas.length !== COLS) continue;
        escribir(ss, v);
        recibidas.push(v.pedido);
      }
      out = { ok: true, recibidas: recibidas };
    }
  } catch (err) {
    out = { ok: false, error: String(err && err.message ? err.message : err) };
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return ContentService.createTextOutput(JSON.stringify({ ok: true, hoja: SpreadsheetApp.getActiveSpreadsheet().getName() })).setMimeType(ContentService.MimeType.JSON);
}

function escribir(ss, v) {
  var sh = ss.getSheetByName(v.pestana);
  if (!sh) {
    if (v.soloCompletar) return;
    sh = nuevaPestana(ss, v.pestana);
  }
  var last = Math.max(sh.getLastRow(), 1);
  var datos = sh.getRange(1, 1, last, COLS).getValues();
  var fila = 0, totales = 0;
  for (var r = 1; r < datos.length; r++) {
    if (String(datos[r][C.PEDIDO - 1]).trim() === v.pedido) fila = r + 1;
    if (!totales && String(datos[r][C.CIUDAD - 1]).trim().toUpperCase() === "TOTALES") totales = r + 1;
  }

  if (fila) { // ya está: completar sin pisar lo que haya
    for (var k = 0; k < SOLO_SI_VACIA.length; k++) {
      var col = SOLO_SI_VACIA[k];
      var nuevo = v.celdas[col - 1];
      if (String(datos[fila - 1][col - 1]).trim() === "" && nuevo !== "" && nuevo !== null) sh.getRange(fila, col).setValue(nuevo);
    }
    if (v.celdas[C.DESPACHADO - 1] === "SI" && String(datos[fila - 1][C.DESPACHADO - 1]).trim().toUpperCase() !== "SI") sh.getRange(fila, C.DESPACHADO).setValue("SI");
    return;
  }
  if (v.soloCompletar) return;

  // Fila nueva: la primera vacía antes de TOTALES; si no hay, se abre una justo encima de TOTALES.
  var fin = totales ? totales - 1 : last;
  var destino = 0;
  for (var q = fin; q >= 2; q--) {
    var vacia = String(datos[q - 1][C.PEDIDO - 1]).trim() === "" && String(datos[q - 1][1]).trim() === "" && String(datos[q - 1][9]).trim() === "" && String(datos[q - 1][C.CONSIGNADO - 1]).trim() === "";
    if (!vacia) break;
    destino = q;
  }
  if (!destino) {
    if (totales) { sh.insertRowBefore(totales); destino = totales; totales++; }
    else destino = last + 1;
  }
  if (destino > 2) sh.getRange(2, 1, 1, COLS).copyTo(sh.getRange(destino, 1, 1, COLS), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
  var celdas = v.celdas.slice();
  celdas[C.X4 - 1] = "=ROUND(N" + destino + "*4/1000)";
  celdas[C.TOTAL - 1] = "=M" + destino + "-N" + destino + "-O" + destino;
  sh.getRange(destino, 1, 1, COLS).setValues([celdas]);
  sumas(sh, totales || 0, destino);
}

/** Vuelve a armar las sumas de TOTALES y PENDIENTE POR PAGAR para que cubran todas las filas de ventas. */
function sumas(sh, totales, ultima) {
  if (!totales) {
    totales = Math.max(sh.getLastRow(), ultima) + 2;
    sh.getRange(totales, C.CIUDAD).setValue("TOTALES");
    sh.getRange(totales + 1, C.CIUDAD).setValue("PENDIENTE POR PAGAR");
    sh.getRange(2, C.CONSIGNADO, 1, 5).copyTo(sh.getRange(totales, C.CONSIGNADO, 2, 5), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
    sh.getRange(totales, C.CIUDAD, 2, 6).setFontWeight("bold");
  }
  var fin = totales - 1;
  var letras = ["M", "N", "O", "P", "Q"];
  for (var i = 0; i < letras.length; i++) sh.getRange(totales, C.CONSIGNADO + i).setFormula("=SUM(" + letras[i] + "2:" + letras[i] + fin + ")");
  var abajo = String(sh.getRange(totales + 1, C.CIUDAD).getValue()).trim().toUpperCase();
  if (abajo === "PENDIENTE POR PAGAR") sh.getRange(totales + 1, C.CONSIGNAR).setFormula('=SUMPRODUCT((R2:R' + fin + '<>"SI")*N2:N' + fin + ")");
}

/** Pestaña de un mes nuevo: copia de la más reciente, sin sus ventas. */
function nuevaPestana(ss, nombre) {
  var hojas = ss.getSheets();
  var modelo = null;
  for (var i = 0; i < hojas.length; i++) {
    if (String(hojas[i].getRange(1, C.PEDIDO).getValue()).trim().toUpperCase() === "PEDIDO") { modelo = hojas[i]; if (/DICIEMBRE 2026/.test(hojas[i].getName())) break; }
  }
  if (!modelo) throw new Error("No encontré una pestaña con la columna PEDIDO para copiar el formato.");
  var sh = modelo.copyTo(ss).setName(nombre);
  ss.setActiveSheet(sh);
  ss.moveActiveSheet(1);
  var last = sh.getLastRow();
  if (last > 2) sh.deleteRows(3, last - 2);
  sh.getRange(2, 1, 1, COLS).clearContent();
  return sh;
}
