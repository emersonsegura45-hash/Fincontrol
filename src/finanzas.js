// Lógica pura de Fincontrol: ingresos, gastos, flujo de caja e inversiones.
// No toca el DOM ni el almacenamiento, para poder probarla con `node --test`.

export const TIPOS = {
  ingreso: 'Ingreso',
  gasto: 'Gasto',
  inversion: 'Inversión',
  retorno: 'Retorno de inversión',
};

export const CATEGORIAS = {
  ingreso: ['Salario', 'Ventas', 'Negocio', 'Saldo inicial', 'Otro'],
  gasto: ['Comida', 'Transporte', 'Vivienda', 'Servicios', 'Estudio', 'Salud', 'Ocio', 'Otro'],
  inversion: ['Productos para reventa', 'Envío / aduana', 'Ahorro / plazo fijo', 'Otro'],
  retorno: ['Venta de productos', 'Intereses', 'Otro'],
};

// Monedas disponibles. La moneda principal es en la que se lleva la caja;
// un movimiento puede pagarse en otra moneda y se convierte con un tipo de cambio.
export const MONEDAS = {
  CRC: 'Colones (₡)',
  USD: 'Dólares ($)',
};
export const MONEDA_PRINCIPAL = 'CRC';

// Días objetivo para recuperar una inversión (la meta del proyecto de reventas).
export const DIAS_META = 30;

const DIA_MS = 24 * 60 * 60 * 1000;
const redondear = (n) => Math.round(n * 100) / 100;

export function nuevoId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function hoyISO(fecha = new Date()) {
  const y = fecha.getFullYear();
  const m = String(fecha.getMonth() + 1).padStart(2, '0');
  const d = String(fecha.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const esFechaISO = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const usaInversion = (tipo) => tipo === 'inversion' || tipo === 'retorno';

/**
 * Valida y normaliza un movimiento. Lanza Error con mensaje en español si algo falla.
 * Un retorno debe apuntar a una inversión que ya exista en `existentes`.
 */
export function crearMovimiento(datos, existentes = [], monedaPrincipal = MONEDA_PRINCIPAL) {
  const tipo = datos.tipo;
  if (!TIPOS[tipo]) throw new Error('Elige un tipo de movimiento válido.');

  let monto = Number(datos.monto);
  if (!Number.isFinite(monto) || monto <= 0) throw new Error('El monto debe ser mayor que 0.');

  // Pago en otra moneda (por ejemplo una compra en AliExpress en dólares):
  // se guarda el monto original y se convierte a la moneda principal.
  let original = null;
  const monedaPago = datos.monedaPago || datos.original?.moneda || monedaPrincipal;
  if (!MONEDAS[monedaPago]) throw new Error('Moneda no válida.');
  if (monedaPago !== monedaPrincipal) {
    const montoOriginal = datos.original ? Number(datos.original.monto) : monto;
    const tipoCambio = Number(datos.original ? datos.original.tipoCambio : datos.tipoCambio);
    if (!Number.isFinite(tipoCambio) || tipoCambio <= 0) {
      throw new Error('Escribe el tipo de cambio (cuántos colones por dólar, por ejemplo 450).');
    }
    if (!Number.isFinite(montoOriginal) || montoOriginal <= 0) throw new Error('El monto debe ser mayor que 0.');
    original = { moneda: monedaPago, monto: redondear(montoOriginal), tipoCambio };
    monto = convertir(montoOriginal, monedaPago, monedaPrincipal, tipoCambio);
  }

  const fecha = datos.fecha || hoyISO();
  if (!esFechaISO(fecha)) throw new Error('La fecha no es válida.');

  let inversion = null;
  if (usaInversion(tipo)) {
    inversion = String(datos.inversion ?? '').trim();
    if (!inversion) throw new Error('Escribe el nombre de la inversión (por ejemplo "Lote audífonos Temu").');
    if (tipo === 'retorno') {
      const existe = existentes.some((m) => m.tipo === 'inversion' && m.inversion === inversion);
      if (!existe) throw new Error(`No hay una inversión llamada "${inversion}". Regístrala primero.`);
    }
  }

  const categoria = CATEGORIAS[tipo].includes(datos.categoria) ? datos.categoria : 'Otro';

  return {
    id: datos.id || nuevoId(),
    tipo,
    monto: redondear(monto),
    fecha,
    categoria,
    descripcion: String(datos.descripcion ?? '').trim(),
    inversion,
    original,
  };
}

/**
 * Convierte entre colones y dólares. `tipoCambio` siempre es colones por dólar.
 */
export function convertir(monto, de, a, tipoCambio) {
  if (de === a) return redondear(monto);
  if (de === 'USD' && a === 'CRC') return redondear(monto * tipoCambio);
  if (de === 'CRC' && a === 'USD') return redondear(monto / tipoCambio);
  throw new Error(`No sé convertir de ${de} a ${a}.`);
}

/** Cuánto suma (+) o resta (−) el movimiento al dinero en caja. */
export function efectoEnCaja(m) {
  return m.tipo === 'ingreso' || m.tipo === 'retorno' ? m.monto : -m.monto;
}

const ordenar = (movs) => [...movs].sort((a, b) => a.fecha.localeCompare(b.fecha));

/** Totales generales y saldo en caja. */
export function resumenGeneral(movimientos, hoy = hoyISO()) {
  const total = (tipo) => redondear(
    movimientos.filter((m) => m.tipo === tipo).reduce((s, m) => s + m.monto, 0),
  );
  const ingresos = total('ingreso');
  const gastos = total('gasto');
  const invertido = total('inversion');
  const retornado = total('retorno');
  const inversiones = resumenInversiones(movimientos, hoy);
  const enCurso = inversiones.filter((i) => i.estado !== 'recuperada');

  return {
    ingresos,
    gastos,
    invertido,
    retornado,
    saldo: redondear(ingresos + retornado - gastos - invertido),
    // Ganancia solo de las inversiones que ya se recuperaron por completo.
    gananciaRealizada: redondear(
      inversiones.filter((i) => i.estado === 'recuperada').reduce((s, i) => s + i.ganancia, 0),
    ),
    // Lo que falta por volver de las inversiones que aún no se recuperan.
    capitalPorRecuperar: redondear(enCurso.reduce((s, i) => s + (i.invertido - i.retornado), 0)),
    inversionesAtrasadas: inversiones.filter((i) => i.estado === 'atrasada').length,
  };
}

/** Flujo de caja por mes (AAAA-MM), con saldo acumulado al cierre de cada mes. */
export function flujoMensual(movimientos) {
  const meses = new Map();
  for (const m of ordenar(movimientos)) {
    const clave = m.fecha.slice(0, 7);
    if (!meses.has(clave)) {
      meses.set(clave, { mes: clave, ingresos: 0, gastos: 0, inversiones: 0, retornos: 0 });
    }
    const g = meses.get(clave);
    const campo = { ingreso: 'ingresos', gasto: 'gastos', inversion: 'inversiones', retorno: 'retornos' }[m.tipo];
    g[campo] = redondear(g[campo] + m.monto);
  }
  let acumulado = 0;
  return [...meses.values()].map((g) => {
    const neto = redondear(g.ingresos + g.retornos - g.gastos - g.inversiones);
    acumulado = redondear(acumulado + neto);
    return { ...g, neto, saldoAcumulado: acumulado };
  });
}

/** Gastos de un mes agrupados por categoría, de mayor a menor. */
export function gastosPorCategoria(movimientos, mes) {
  const grupos = {};
  for (const m of movimientos) {
    if (m.tipo !== 'gasto' || (mes && !m.fecha.startsWith(mes))) continue;
    grupos[m.categoria] = redondear((grupos[m.categoria] ?? 0) + m.monto);
  }
  return Object.entries(grupos)
    .map(([categoria, total]) => ({ categoria, total }))
    .sort((a, b) => b.total - a.total);
}

/**
 * Resumen de cada inversión: lo invertido, lo que ha vuelto, ganancia, ROI
 * y si se recuperó dentro de la meta de días.
 */
export function resumenInversiones(movimientos, hoy = hoyISO()) {
  const grupos = new Map();
  for (const m of ordenar(movimientos)) {
    if (!usaInversion(m.tipo)) continue;
    if (!grupos.has(m.inversion)) {
      grupos.set(m.inversion, { nombre: m.inversion, invertido: 0, retornado: 0, inicio: null, recuperadaEl: null });
    }
    const g = grupos.get(m.inversion);
    if (m.tipo === 'inversion') {
      g.invertido = redondear(g.invertido + m.monto);
      g.inicio ??= m.fecha;
    } else {
      g.retornado = redondear(g.retornado + m.monto);
    }
    if (g.invertido > 0 && g.retornado >= g.invertido) g.recuperadaEl ??= m.fecha;
    else g.recuperadaEl = null;
  }

  return [...grupos.values()].map((g) => {
    const ganancia = redondear(g.retornado - g.invertido);
    const hasta = g.recuperadaEl ?? hoy;
    const dias = g.inicio ? Math.max(0, Math.floor((Date.parse(hasta) - Date.parse(g.inicio)) / DIA_MS)) : 0;
    let estado;
    if (g.recuperadaEl) estado = 'recuperada';
    else if (dias > DIAS_META) estado = 'atrasada';
    else estado = 'en_curso';
    return {
      nombre: g.nombre,
      invertido: g.invertido,
      retornado: g.retornado,
      ganancia,
      roi: g.invertido > 0 ? redondear((ganancia / g.invertido) * 100) : null,
      recuperado: g.invertido > 0 ? Math.min(100, redondear((g.retornado / g.invertido) * 100)) : 0,
      inicio: g.inicio,
      dias,
      estado,
    };
  });
}

/** Valida un respaldo importado y devuelve { moneda, movimientos }. */
export function leerRespaldo(texto) {
  let datos;
  try {
    datos = JSON.parse(texto);
  } catch {
    throw new Error('El archivo no es un JSON válido.');
  }
  if (!datos || !Array.isArray(datos.movimientos)) {
    throw new Error('El respaldo debe tener la lista "movimientos".');
  }
  const moneda = datos.moneda ?? MONEDA_PRINCIPAL;
  if (!MONEDAS[moneda]) throw new Error(`La moneda "${moneda}" no es válida.`);
  // Las inversiones van primero para que los retornos encuentren a su inversión.
  const ordenados = [...datos.movimientos].sort(
    (a, b) => (a.tipo === 'retorno') - (b.tipo === 'retorno'),
  );
  const validos = [];
  for (const m of ordenados) validos.push(crearMovimiento(m, validos, moneda));
  return { moneda, movimientos: ordenar(validos) };
}
