const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Resolver módulo xlsx
let XLSX;
try {
  XLSX = require('xlsx');
} catch (e) {
  XLSX = require('c:/PROYECTOS/SIPRO_07/frontend/node_modules/xlsx');
}

function parseNumber(val) {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  let s = String(val).trim().replace(/[\$\s%]/g, '');
  if (!s) return null;
  const hasDot = s.includes('.');
  const hasComma = s.includes(',');
  if (hasDot && hasComma) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (hasComma) {
    const parts = s.split(',');
    if (parts.length === 2 && parts[1].length !== 3) {
      s = s.replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  }
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

function excelSerialToIso(serial) {
  if (typeof serial !== 'number' || serial < 40000 || serial > 65000) return null;
  // Usar Math.floor para evitar desfases por hora fraccionaria (ej. 46366.20833 -> 2026-12-10)
  const days = Math.floor(serial);
  const d = new Date((days - 25569) * 86400 * 1000);
  if (isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

function parseHeaderDate(val) {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return excelSerialToIso(val);
  if (val instanceof Date && !isNaN(val.getTime())) return val.toISOString().slice(0, 10);
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m1 = s.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (m1) return `${m1[3]}-${m1[2]}-${m1[1]}`;
  return null;
}

function normalizeText(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function detectTipoValorFromSection(text) {
  const u = normalizeText(text);
  if (u.includes('PREFERID')) return 'ACCIONES_PREFERIDAS';
  if (u.includes('CERTIFICADO') && u.includes('APORT')) return 'CERTIFICADOS_APORTACION';
  if (u.includes('CUOTA') && u.includes('PARTICIP')) return 'CUOTAS_PARTICIPACION';
  if (u.includes('TITULARIZAD') || u === 'VTP') return 'VTP';
  if (u === 'ACCIONES' || u.startsWith('ACCIONES ORDINARIAS')) return 'ACCIONES';
  return null;
}

function sha256File(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

/**
 * Parsea un archivo de agente 15:30 (RentaVariableDemandas_*.xlsx o RentaVariableOfertas_*.xlsx)
 */
function parseAgenteFile(filePath, tipo) {
  if (!filePath || !fs.existsSync(filePath)) {
    return { ok: false, orders: [], hora_captura: null, filename: null };
  }

  const filename = path.basename(filePath);
  let horaCaptura = null;
  const mHora = filename.match(/_(\d{4})_(\d{2})_(\d{2})_(\d{2})_(\d{2})_(\d{2})\.xlsx$/i);
  if (mHora) {
    horaCaptura = `${mHora[4]}:${mHora[5]}:${mHora[6]}`;
  }

  const wb = XLSX.readFile(filePath);
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

  let headerRow = -1;
  let colEmisor = 0, colMonto = 1, colPrecio = 2, colCond = 3, colProc = 4;

  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const norm = rows[i].map(normalizeText);
    if (norm.includes('EMISOR') && norm.includes('PRECIO')) {
      headerRow = i;
      colEmisor = norm.indexOf('EMISOR');
      colMonto = norm.findIndex(v => v === 'MONTO' || v === 'CANTIDAD' || v === 'NUMERO');
      colPrecio = norm.indexOf('PRECIO');
      colCond = norm.findIndex(v => v.startsWith('CONDIC'));
      colProc = norm.findIndex(v => v.startsWith('PROCED'));
      break;
    }
  }

  const startIdx = headerRow >= 0 ? headerRow + 1 : 1;
  const orders = [];

  for (let i = startIdx; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.length < 3) continue;
    const emisorRaw = String(r[colEmisor] || '').trim();
    const cantidad = parseNumber(r[colMonto]);
    const precio = parseNumber(r[colPrecio]);
    if (!emisorRaw || cantidad === null || cantidad <= 0 || precio === null || precio <= 0) {
      continue;
    }

    const cond = colCond >= 0 ? String(r[colCond] || '').trim() : 'T + 3';
    const procRaw = colProc >= 0 ? String(r[colProc] || '').trim().toUpperCase() : '';
    const procedencia = procRaw ? procRaw.charAt(0) : null;

    orders.push({
      tipo,
      emisor_raw: emisorRaw,
      cantidad: Number(cantidad.toFixed(4)),
      precio: Number(precio.toFixed(6)),
      volumen_usd: Number((cantidad * precio).toFixed(2)),
      condicion: cond || 'T + 3',
      procedencia,
      hora_captura: horaCaptura,
      archivo_origen: filename,
    });
  }

  return { ok: true, orders, hora_captura: horaCaptura, filename };
}

/**
 * Parsea un boletín ofertas-y-demandas_YYYY_MM_DD.xls con detección dinámica de columnas
 * (soporta formato 2024-2025 y formato 2026)
 */
function parseBoletinFile(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    return { ok: false, error: 'Archivo no encontrado', filename: null };
  }

  const filename = path.basename(filePath);
  const sha256 = sha256File(filePath);

  let wb;
  try {
    wb = XLSX.readFile(filePath);
  } catch (e) {
    return { ok: false, error: `Error leyendo XLS: ${e.message}`, filename, sha256 };
  }

  const sheetName = wb.SheetNames.find(n => normalizeText(n).includes('OFERTA')) || wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

  // 1. Localizar fecha interna en filas 0..9
  let fechaInterna = null;
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    for (let c = 0; c < rows[i].length; c++) {
      const dt = parseHeaderDate(rows[i][c]);
      if (dt) {
        fechaInterna = dt;
        break;
      }
    }
    if (fechaInterna) break;
  }

  // 2. Localizar sección RENTA VARIABLE y filas de encabezado
  let rvStartRow = -1;
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const joined = rows[i].map(normalizeText).join(' ');
    if (joined.includes('RENTA VARIABLE')) {
      rvStartRow = i;
      break;
    }
  }

  if (rvStartRow < 0) {
    return {
      ok: false,
      error: 'No se encontró la sección RENTA VARIABLE',
      filename,
      sha256,
      fecha_interna: fechaInterna,
      orders: [],
      clases_detectadas: [],
    };
  }

  // Buscar fila con EMISOR / DEMANDAS / OFERTAS y fila sub-encabezado con Número / Precio / Mínimo
  let colEmisor = 1;
  let colSeb = 2;
  let ofertasSplitCol = 12;
  let subHeaderRow = rvStartRow + 2;

  for (let i = rvStartRow; i < Math.min(rows.length, rvStartRow + 8); i++) {
    const norm = rows[i].map(normalizeText);
    const idxEm = norm.indexOf('EMISOR');
    const idxOf = norm.indexOf('OFERTAS');
    if (idxEm >= 0 && idxOf >= 0) {
      colEmisor = idxEm;
      colSeb = idxEm + 1;
      ofertasSplitCol = idxOf;
      subHeaderRow = i + 1;
      break;
    }
  }

  let colLq = -1;
  let colFv = -1;
  let colDemNum = -1;
  let colDemPrecio = -1;
  let colOfPrecio = -1;
  let colOfNum = -1;
  let colOfMin = -1;

  const subRow = (rows[subHeaderRow] || []).map(normalizeText);
  for (let c = 0; c < subRow.length; c++) {
    const lbl = subRow[c];
    if (!lbl) continue;
    if (lbl === 'LQ') colLq = c;
    else if (lbl === 'FV') colFv = c;
    else if (c < ofertasSplitCol) {
      if (lbl === 'NUMERO' || lbl === 'CANTIDAD') colDemNum = c;
      else if (lbl === 'PRECIO') colDemPrecio = c;
    } else {
      if (lbl === 'PRECIO' && colOfPrecio < 0) colOfPrecio = c;
      else if ((lbl === 'NUMERO' || lbl === 'CANTIDAD') && colOfNum < 0) colOfNum = c;
      else if (lbl === 'MINIMO' && colOfMin < 0) colOfMin = c;
    }
  }

  const formatoDetectado = colLq >= 0 ? 'OYD_2026' : 'OYD_2024_2025';

  // Fallback seguro si alguna etiqueta vino ligeramente distinta
  if (colDemNum < 0 || colDemPrecio < 0 || colOfPrecio < 0 || colOfNum < 0) {
    if (formatoDetectado === 'OYD_2026') {
      colLq = colLq >= 0 ? colLq : 3;
      colFv = colFv >= 0 ? colFv : 4;
      colDemNum = colDemNum >= 0 ? colDemNum : 8;
      colDemPrecio = colDemPrecio >= 0 ? colDemPrecio : 10;
      colOfPrecio = colOfPrecio >= 0 ? colOfPrecio : 15;
      colOfNum = colOfNum >= 0 ? colOfNum : 16;
      colOfMin = colOfMin >= 0 ? colOfMin : 19;
    } else {
      colFv = colFv >= 0 ? colFv : 3;
      colDemNum = colDemNum >= 0 ? colDemNum : 7;
      colDemPrecio = colDemPrecio >= 0 ? colDemPrecio : 9;
      colOfPrecio = colOfPrecio >= 0 ? colOfPrecio : 14;
      colOfMin = colOfMin >= 0 ? colOfMin : 15;
      colOfNum = colOfNum >= 0 ? colOfNum : 16;
    }
  }

  // 3. Recorrer sección RENTA VARIABLE hasta RENTA FIJA
  let currentTipoValor = 'ACCIONES';
  let currentEmisor = null;
  let currentSeb = null;
  let currentLq = null;
  let currentFv = 'T + 3';

  const orders = [];
  const clasesMap = {};
  let rvRowsCount = 0;

  for (let i = subHeaderRow + 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r) continue;

    const rawEm = String(r[colEmisor] || '').trim();
    const rawSeb = String(r[colSeb] || '').trim().toUpperCase();
    const rowText = normalizeText(rawEm);

    // Fin de la sección Renta Variable
    if (rowText.includes('RENTA FIJA')) {
      break;
    }

    const demNum = parseNumber(r[colDemNum]);
    const demPrecio = parseNumber(r[colDemPrecio]);
    const ofPrecio = parseNumber(r[colOfPrecio]);
    const ofNum = parseNumber(r[colOfNum]);
    const ofMin = colOfMin >= 0 ? parseNumber(r[colOfMin]) : null;

    // Detectar cambio de subsección (ACCIONES, ACCIONES PREFERIDAS, CERTIFICADOS DE APORTACIÓN, VTP...)
    if (rawEm && !rawSeb && demPrecio === null && ofPrecio === null) {
      const detectedSec = detectTipoValorFromSection(rawEm);
      if (detectedSec) {
        currentTipoValor = detectedSec;
        currentEmisor = null;
        currentSeb = null;
      }
      continue;
    }

    // Nuevo emisor/clase con código SEB
    if (rawSeb && /^[A-Z0-9]{2,12}$/.test(rawSeb)) {
      currentSeb = rawSeb;
      currentEmisor = rawEm || currentEmisor || rawSeb;
      const lqVal = colLq >= 0 ? normalizeText(r[colLq]) : '';
      currentLq = colLq >= 0 ? (lqVal === 'NL' ? 'NL' : 'L') : null;
      const fvNum = colFv >= 0 ? parseNumber(r[colFv]) : null;
      currentFv = fvNum !== null ? `T + ${Math.round(fvNum)}` : 'T + 3';

      if (!clasesMap[currentSeb]) {
        clasesMap[currentSeb] = {
          codigo_seb: currentSeb,
          emisor_canonico: currentEmisor.replace(/\.+$/, '').trim(),
          tipo_valor: currentTipoValor,
        };
      }
    } else if (rawEm && !rawSeb && currentEmisor && normalizeText(rawEm) !== normalizeText(currentEmisor)) {
      // Apareció un emisor diferente sin código SEB: no heredar el SEB del emisor anterior
      currentSeb = null;
      currentEmisor = rawEm;
    }

    if (!currentSeb && !currentEmisor) continue;

    let hadData = false;
    if (demNum !== null && demNum > 0 && demPrecio !== null && demPrecio > 0) {
      hadData = true;
      orders.push({
        tipo: 'DEMANDA',
        codigo_seb: currentSeb,
        tipo_valor: currentTipoValor,
        emisor_raw: currentEmisor,
        cantidad: Number(demNum.toFixed(4)),
        precio: Number(demPrecio.toFixed(6)),
        volumen_usd: Number((demNum * demPrecio).toFixed(2)),
        lote_minimo: null,
        condicion: currentFv,
        liquidez_bvq: currentLq,
        archivo_origen: filename,
      });
    }

    if (ofNum !== null && ofNum > 0 && ofPrecio !== null && ofPrecio > 0) {
      hadData = true;
      orders.push({
        tipo: 'OFERTA',
        codigo_seb: currentSeb,
        tipo_valor: currentTipoValor,
        emisor_raw: currentEmisor,
        cantidad: Number(ofNum.toFixed(4)),
        precio: Number(ofPrecio.toFixed(6)),
        volumen_usd: Number((ofNum * ofPrecio).toFixed(2)),
        lote_minimo: ofMin !== null && ofMin > 0 ? Number(ofMin.toFixed(4)) : null,
        condicion: currentFv,
        liquidez_bvq: currentLq,
        archivo_origen: filename,
      });
    }

    if (hadData) rvRowsCount++;
  }

  return {
    ok: true,
    filename,
    sha256,
    fecha_interna: fechaInterna,
    formato_detectado: formatoDetectado,
    filas_rv: rvRowsCount,
    orders,
    clases_detectadas: Object.values(clasesMap),
  };
}

// ==================== CLI ENTRYPOINT ====================
function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
      args[k] = v;
    }
  }
  return args;
}

const args = parseArgs(process.argv);

try {
  if (args.mode === 'agente') {
    const dem = args.demandas ? parseAgenteFile(args.demandas, 'DEMANDA') : { ok: false, orders: [] };
    const ofe = args.ofertas ? parseAgenteFile(args.ofertas, 'OFERTA') : { ok: false, orders: [] };
    console.log(JSON.stringify({
      success: dem.ok || ofe.ok,
      hora_captura: dem.hora_captura || ofe.hora_captura || null,
      orders: [...dem.orders, ...ofe.orders],
      count_demandas: dem.orders.length,
      count_ofertas: ofe.orders.length,
    }));
  } else if (args.mode === 'boletin') {
    const res = parseBoletinFile(args.file);
    console.log(JSON.stringify({ success: res.ok, ...res }));
  } else if (args.mode === 'batch') {
    const manifest = JSON.parse(fs.readFileSync(args.manifest, 'utf8'));
    const out = [];
    for (const item of manifest) {
      const entry = { fecha: item.fecha, agente: null, boletin: null };
      if (item.demandas || item.ofertas) {
        const dem = item.demandas ? parseAgenteFile(item.demandas, 'DEMANDA') : { ok: false, orders: [] };
        const ofe = item.ofertas ? parseAgenteFile(item.ofertas, 'OFERTA') : { ok: false, orders: [] };
        if (dem.ok || ofe.ok) {
          entry.agente = {
            hora_captura: dem.hora_captura || ofe.hora_captura || null,
            orders: [...dem.orders, ...ofe.orders],
            count_demandas: dem.orders.length,
            count_ofertas: ofe.orders.length,
          };
        }
      }
      if (item.boletin) {
        entry.boletin = parseBoletinFile(item.boletin);
      }
      out.push(entry);
    }
    if (args.output) {
      fs.writeFileSync(args.output, JSON.stringify({ success: true, items: out }));
      console.log(JSON.stringify({ success: true, count: out.length, output: args.output }));
    } else {
      console.log(JSON.stringify({ success: true, items: out }));
    }
  } else {
    console.log(JSON.stringify({ success: false, error: 'Modo inválido. Use --mode agente|boletin|batch' }));
    process.exit(1);
  }
} catch (err) {
  console.log(JSON.stringify({ success: false, error: err.message }));
  process.exit(1);
}
