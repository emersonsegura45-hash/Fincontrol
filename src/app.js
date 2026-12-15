// Interfaz de Fincontrol: conecta el formulario y las tablas con la lógica de finanzas.js.
import {
  TIPOS, CATEGORIAS, DIAS_META,
  crearMovimiento, efectoEnCaja, resumenGeneral, flujoMensual,
  gastosPorCategoria, resumenInversiones, hoyISO, leerRespaldo,
} from './finanzas.js';

const CLAVE = 'fincontrol.v1';
const MONEDA = 'USD';

const formatoDinero = new Intl.NumberFormat('es-CR', { style: 'currency', currency: MONEDA });
const dinero = (n) => formatoDinero.format(n);
const formatoMes = new Intl.DateTimeFormat('es-CR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const nombreMes = (aaaamm) => formatoMes.format(new Date(`${aaaamm}-01T00:00:00Z`));

const ESTADOS = {
  en_curso: 'En curso',
  atrasada: `Más de ${DIAS_META} días`,
  recuperada: 'Recuperada',
};

const $ = (sel) => document.querySelector(sel);
const form = $('#form-movimiento');

let datos = cargar();

function cargar() {
  try {
    const guardado = localStorage.getItem(CLAVE);
    return guardado ? leerRespaldo(guardado) : { movimientos: [] };
  } catch {
    return { movimientos: [] };
  }
}

function guardar() {
  localStorage.setItem(CLAVE, JSON.stringify(datos));
}

function avisar(texto, tipo = 'ok') {
  const el = $('#mensaje');
  el.textContent = texto;
  el.className = tipo;
}

function opciones(select, lista) {
  select.replaceChildren(...lista.map(([valor, texto]) => new Option(texto, valor)));
}

function celda(fila, texto, clase = '') {
  const td = fila.insertCell();
  td.textContent = texto;
  if (clase) td.className = clase;
  return td;
}

function filaVacia(cuerpo, columnas, texto) {
  const td = celda(cuerpo.insertRow(), texto, 'vacio');
  td.colSpan = columnas;
}

const claseSigno = (n) => (n > 0 ? 'num positivo' : n < 0 ? 'num negativo' : 'num');
const porcentaje = (n) => (n === null ? '—' : `${n} %`);

function ajustarFormulario() {
  const tipo = form.tipo.value;
  opciones(form.categoria, CATEGORIAS[tipo].map((c) => [c, c]));
  const usaInversion = tipo === 'inversion' || tipo === 'retorno';
  $('#campo-inversion').hidden = !usaInversion;
  form.inversion.required = usaInversion;
}

function pintarResumen(movs) {
  const r = resumenGeneral(movs);
  const tarjetas = [
    ['Saldo en caja', dinero(r.saldo), claseSigno(r.saldo)],
    ['Ingresos', dinero(r.ingresos)],
    ['Gastos', dinero(r.gastos)],
    ['Invertido', dinero(r.invertido)],
    ['Retornos de inversión', dinero(r.retornado)],
    ['Por recuperar', dinero(r.capitalPorRecuperar)],
    ['Ganancia realizada', dinero(r.gananciaRealizada), claseSigno(r.gananciaRealizada)],
    [`Inversiones con más de ${DIAS_META} días`, String(r.inversionesAtrasadas)],
  ];
  $('#resumen').replaceChildren(...tarjetas.map(([etiqueta, valor, clase]) => {
    const div = document.createElement('div');
    div.className = 'tarjeta';
    const e = document.createElement('div');
    e.className = 'etiqueta';
    e.textContent = etiqueta;
    const v = document.createElement('div');
    v.className = `valor ${clase ?? ''}`;
    v.textContent = valor;
    div.append(e, v);
    return div;
  }));
}

function pintarInversiones(movs) {
  const inversiones = resumenInversiones(movs);
  const cuerpo = $('#tabla-inversiones');
  cuerpo.replaceChildren();
  for (const i of inversiones) {
    const fila = cuerpo.insertRow();
    celda(fila, i.nombre);
    celda(fila, dinero(i.invertido), 'num');
    celda(fila, dinero(i.retornado), 'num');
    celda(fila, dinero(i.ganancia), claseSigno(i.ganancia));
    celda(fila, porcentaje(i.roi), i.roi === null ? 'num' : claseSigno(i.roi));
    const tdBarra = fila.insertCell();
    const barra = document.createElement('progress');
    barra.max = 100;
    barra.value = i.recuperado;
    barra.title = `${i.recuperado} % recuperado`;
    tdBarra.append(barra, ` ${i.recuperado} %`);
    celda(fila, String(i.dias), 'num');
    const chip = document.createElement('span');
    chip.className = `estado ${i.estado}`;
    chip.textContent = ESTADOS[i.estado];
    fila.insertCell().append(chip);
  }
  if (!inversiones.length) filaVacia(cuerpo, 8, 'Todavía no hay inversiones. Registra un movimiento de tipo "Inversión".');

  // Sugerencias del campo "Inversión" y validación de retornos.
  $('#lista-inversiones').replaceChildren(...inversiones.map((i) => new Option(i.nombre)));
}

function pintarFlujo(movs) {
  const cuerpo = $('#tabla-flujo');
  cuerpo.replaceChildren();
  const meses = flujoMensual(movs).reverse();
  for (const m of meses) {
    const fila = cuerpo.insertRow();
    celda(fila, nombreMes(m.mes));
    celda(fila, dinero(m.ingresos), 'num');
    celda(fila, dinero(m.gastos), 'num');
    celda(fila, dinero(m.inversiones), 'num');
    celda(fila, dinero(m.retornos), 'num');
    celda(fila, dinero(m.neto), claseSigno(m.neto));
    celda(fila, dinero(m.saldoAcumulado), claseSigno(m.saldoAcumulado));
  }
  if (!meses.length) filaVacia(cuerpo, 7, 'Sin movimientos todavía.');

  const selector = $('#mes-gastos');
  const elegido = selector.value;
  opciones(selector, [['', 'Todos los meses'], ...meses.map((m) => [m.mes, nombreMes(m.mes)])]);
  if ([...selector.options].some((o) => o.value === elegido)) selector.value = elegido;
}

function pintarGastos(movs) {
  const grupos = gastosPorCategoria(movs, $('#mes-gastos').value);
  const cont = $('#gastos-categoria');
  cont.replaceChildren();
  const maximo = grupos[0]?.total ?? 0;
  for (const g of grupos) {
    const fila = document.createElement('div');
    fila.className = 'barra-fila';
    const nombre = document.createElement('span');
    nombre.textContent = g.categoria;
    const pista = document.createElement('span');
    pista.className = 'barra-pista';
    const relleno = document.createElement('span');
    relleno.className = 'barra-relleno';
    relleno.style.width = `${(g.total / maximo) * 100}%`;
    pista.append(relleno);
    const monto = document.createElement('span');
    monto.className = 'num';
    monto.textContent = dinero(g.total);
    fila.append(nombre, pista, monto);
    cont.append(fila);
  }
  if (!grupos.length) cont.textContent = 'Sin gastos en este periodo.';
}

function pintarMovimientos(movs) {
  const cuerpo = $('#tabla-movimientos');
  cuerpo.replaceChildren();
  const recientes = [...movs].sort((a, b) => b.fecha.localeCompare(a.fecha));
  for (const m of recientes) {
    const fila = cuerpo.insertRow();
    celda(fila, m.fecha);
    celda(fila, TIPOS[m.tipo]);
    celda(fila, m.categoria);
    celda(fila, [m.inversion, m.descripcion].filter(Boolean).join(' · '));
    celda(fila, dinero(efectoEnCaja(m)), claseSigno(efectoEnCaja(m)));
    const borrar = document.createElement('button');
    borrar.type = 'button';
    borrar.className = 'secundario';
    borrar.textContent = 'Eliminar';
    borrar.addEventListener('click', () => eliminar(m));
    fila.insertCell().append(borrar);
  }
  if (!recientes.length) filaVacia(cuerpo, 6, 'Sin movimientos todavía.');
}

function pintar() {
  const movs = datos.movimientos;
  pintarResumen(movs);
  pintarInversiones(movs);
  pintarFlujo(movs);
  pintarGastos(movs);
  pintarMovimientos(movs);
}

function eliminar(m) {
  const tieneRetornos = m.tipo === 'inversion'
    && datos.movimientos.filter((x) => x.inversion === m.inversion && x.tipo === 'inversion').length === 1
    && datos.movimientos.some((x) => x.tipo === 'retorno' && x.inversion === m.inversion);
  if (tieneRetornos) {
    avisar(`Primero elimina los retornos de "${m.inversion}".`, 'error');
    return;
  }
  if (!confirm(`¿Eliminar este movimiento de ${dinero(m.monto)}?`)) return;
  datos.movimientos = datos.movimientos.filter((x) => x.id !== m.id);
  guardar();
  pintar();
  avisar('Movimiento eliminado.');
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  try {
    const campos = Object.fromEntries(new FormData(form).entries());
    const mov = crearMovimiento(campos, datos.movimientos);
    datos.movimientos.push(mov);
    guardar();
    const tipo = form.tipo.value;
    form.reset();
    form.tipo.value = tipo;
    form.fecha.value = hoyISO();
    ajustarFormulario();
    pintar();
    avisar(`Movimiento guardado: ${TIPOS[mov.tipo].toLowerCase()} de ${dinero(mov.monto)}.`);
  } catch (err) {
    avisar(err.message, 'error');
  }
});

form.tipo.addEventListener('change', ajustarFormulario);
$('#mes-gastos').addEventListener('change', () => pintarGastos(datos.movimientos));

$('#exportar').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(datos, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `fincontrol-${hoyISO()}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
});

$('#importar').addEventListener('change', async (e) => {
  const archivo = e.target.files[0];
  if (!archivo) return;
  try {
    datos = leerRespaldo(await archivo.text());
    guardar();
    pintar();
    avisar('Respaldo importado.');
  } catch (err) {
    avisar(err.message, 'error');
  }
  e.target.value = '';
});

opciones(form.tipo, Object.entries(TIPOS));
form.fecha.value = hoyISO();
ajustarFormulario();
pintar();
