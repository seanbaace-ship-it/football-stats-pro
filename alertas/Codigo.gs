/**
 * Avisos en vivo de corners y goles por Telegram, corriendo en Google Apps Script.
 * Solo avisa: no apuesta.
 *
 * Regla: la cuota en vivo es 1,50 o más y la probabilidad calculada es 70 % o más.
 * La probabilidad sale del promedio de corners/goles de los dos equipos repartido
 * en los minutos que faltan. Es un cálculo sencillo: no ve cómo se está jugando.
 * Las cuotas vienen de API-Football sin nombre de casa: son de referencia.
 *
 * Las claves NO van en este archivo. Se guardan en
 * Configuración del proyecto > Propiedades del script:
 *   CLAVE_BOT     la clave del bot (BotFather)
 *   CLAVE_FUTBOL  la clave de API-Football
 *
 * Para encender: ejecutar la función instalar. Para apagar: ejecutar apagar.
 */

const API = 'https://v3.football.api-sports.io';
const DATOS = 'https://seanbaace-ship-it.github.io/football-stats-pro/data/matches.json';
const ZONA = 'America/Bogota';

const CUOTA_MIN = 1.50;
const PROB_MIN = 0.70;
const DIFERENCIA_MAX = 0.15; // si el cálculo se aleja más que esto de la cuota, no se avisa
const MINUTO_DESDE = 5;
const MINUTO_HASTA = 75;
const MAX_PARTIDOS = 2;
const HORA_REVISAR = 6;      // desde las 6:00 a. m. mira qué partidos hay
const MINUTOS = 60 * 1000;

// ligas que se prefieren cuando hay más partidos que cupo
const PRIORIDAD = [39, 140, 135, 78, 61, 94, 88, 40, 203, 144];

// Número de la liga en API-Football -> nombre de la liga en los datos
const LIGAS = {
  39: 'Premier League', 40: 'Championship', 41: 'League One', 42: 'League Two', 43: 'National League',
  140: 'La Liga', 141: 'Segunda División', 135: 'Serie A', 136: 'Serie B',
  78: 'Bundesliga', 79: '2. Bundesliga', 61: 'Ligue 1', 62: 'Ligue 2',
  88: 'Eredivisie', 144: 'Pro League Bélgica', 94: 'Primeira Liga', 203: 'Süper Lig',
  197: 'Super League Grecia', 179: 'Scottish Premiership', 180: 'Scottish Championship',
  183: 'Scottish League One', 184: 'Scottish League Two'
};

// Nombres que API-Football escribe distinto a los datos
const ALIAS = {
  'manchester united': 'Man United', 'manchester city': 'Man City', 'nottingham forest': "Nott'm Forest",
  'paris saint germain': 'Paris SG', 'atletico madrid': 'Ath Madrid', 'athletic': 'Ath Bilbao',
  'real sociedad': 'Sociedad', 'real betis': 'Betis', 'celta vigo': 'Celta', 'rayo vallecano': 'Vallecano',
  'espanyol': 'Espanol', 'deportivo coruna': 'La Coruna', 'deportivo la coruna': 'La Coruna',
  'racing santander': 'Santander', 'sporting gijon': 'Sp Gijon', 'real sociedad ii': 'Sociedad B',
  'celta de vigo ii': 'Celta B', 'borussia dortmund': 'Dortmund', 'borussia monchengladbach': "M'gladbach",
  'eintracht frankfurt': 'Ein Frankfurt', 'bayer leverkusen': 'Leverkusen', 'bayern munchen': 'Bayern Munich',
  'sporting cp': 'Sp Lisbon', 'sporting braga': 'Sp Braga', 'braga': 'Sp Braga', 'vitoria guimaraes': 'Guimaraes',
  'sheffield utd': 'Sheffield United', 'sheffield wednesday': 'Sheffield Weds', 'bristol rovers': 'Bristol Rvs',
  'peterborough': 'Peterboro', 'wolverhampton wanderers': 'Wolves', 'union st gilloise': 'St. Gilloise',
  'fortuna sittard': 'For Sittard', 'nec nijmegen': 'Nijmegen', 'psv': 'PSV Eindhoven',
  'olympiakos piraeus': 'Olympiakos', 'istanbul basaksehir': 'Buyuksehyr', 'basaksehir': 'Buyuksehyr',
  'goztepe': 'Goztep', 'saint etienne': 'St Etienne', 'stade brestois 29': 'Brest',
  'estrela amadora': 'Estrela', 'queen of the south': 'Queen of Sth', 'raith rovers': 'Raith Rvs',
  'hamilton academical': 'Hamilton', 'inverness caledonian thistle': 'Inverness C',
  'airdrieonians': 'Airdrie Utd', 'ayr utd': 'Ayr'
};
const SOBRAN = ['fc', 'cf', 'afc', 'sc', 'ac', 'as', 'ss', 'ssc', 'us', 'cd', 'sd', 'ud', 'rc', 'rcd', 'sv',
  'vfl', 'vfb', 'tsg', 'fsv', 'sk', 'bk', 'kv', 'krc', 'kaa', 'rsc', 'club', 'calcio', '1', '04',
  '05', '1846', '1899'];

const MERCADOS = { 'Total Corners': 'corners', 'Asian Corners': 'corners', 'Match Goals': 'goles', 'Over/Under Line': 'goles' };


// ---------- encender y apagar ----------

function instalar() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('CLAVE_BOT') || !props.getProperty('CLAVE_FUTBOL')) {
    throw new Error('Faltan las claves. Agrega CLAVE_BOT y CLAVE_FUTBOL en Configuración del proyecto > Propiedades del script.');
  }
  const r = telegram('getUpdates', {});
  if (!r.ok) throw new Error('Telegram no aceptó la clave del bot: ' + r.description);
  const chats = r.result.filter(u => u.message && u.message.chat.type === 'private').map(u => u.message.chat);
  if (chats.length) props.setProperty('CHAT', String(chats[chats.length - 1].id));
  if (!props.getProperty('CHAT')) {
    throw new Error("Escríbele 'hola' a tu bot en Telegram y vuelve a ejecutar instalar.");
  }

  consultasLibres(); // comprueba que API-Football responda desde Google
  const plan = planear(cargarPartidos());

  apagar();
  ScriptApp.newTrigger('revisar').timeBased().everyMinutes(5).create();
  guardar({ dia: hoy(), plan: plan });
  avisar(plan.length
    ? '🟢 Alertas encendidas en Google.\nHoy vigilo:\n' + enLista(plan) + '\n\nSolo te escribo una apuesta si cumple la regla.'
    : '🟢 Alertas encendidas en Google.\nHoy ya no quedan partidos de tus ligas. Mañana después de las 6 te digo cuáles vigilo.');
}

function apagar() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'revisar')
    .forEach(t => ScriptApp.deleteTrigger(t));
}


// ---------- lo que Google ejecuta cada 5 minutos ----------

function revisar() {
  const candado = LockService.getScriptLock();
  if (!candado.tryLock(1000)) return;
  try {
    revisarAhora();
  } finally {
    candado.releaseLock();
  }
}

function revisarAhora() {
  const props = PropertiesService.getScriptProperties();
  let estado = JSON.parse(props.getProperty('ESTADO') || '{"dia":"","plan":[]}');

  if (estado.dia !== hoy()) {
    if (Number(Utilities.formatDate(new Date(), ZONA, 'H')) < HORA_REVISAR) return;
    let plan;
    try {
      plan = planear(cargarPartidos());
    } catch (e) {
      const fallos = Number(props.getProperty('FALLOS') || 0) + 1;
      props.setProperty('FALLOS', String(fallos));
      if (fallos === 6) avisar('⚠️ No he podido consultar los partidos de hoy: ' + e.message);
      return;
    }
    props.deleteProperty('FALLOS');
    estado = { dia: hoy(), plan: plan };
    guardar(estado);
    avisar(plan.length ? '📅 Hoy vigilo:\n' + enLista(plan) : '📅 Hoy no encontré partidos de tus ligas.');
    return;
  }

  const ahora = Date.now();
  estado.plan.slice().forEach(p => {
    if (ahora > p.inicio + 115 * MINUTOS) terminar(p, estado);
  });
  const activos = estado.plan.filter(p => ahora >= p.inicio + MINUTO_DESDE * MINUTOS);
  if (!activos.length) {
    guardar(estado);
    return; // sin partidos en juego no se gasta ninguna consulta
  }

  try {
    if (consultasLibres() < 1 + activos.length) {
      avisar('⛔ Se acabaron las consultas gratis de hoy y dejo de vigilar. Se renuevan a las 7:00 p. m.');
      estado.plan = [];
      guardar(estado);
      return;
    }
    const vivas = {};
    pedir('/odds/live').forEach(e => { vivas[e.fixture.id] = e; });
    activos.forEach(p => {
      const entrada = vivas[p.id];
      if (!entrada) {
        p.sinCuotas += 1;
        if (p.sinCuotas >= 6) terminar(p, estado); // media hora sin nada
        return;
      }
      p.sinCuotas = 0;
      p.conCuotas = true;
      revisarPartido(p, entrada);
      if ((entrada.fixture.status.elapsed || 0) > MINUTO_HASTA) terminar(p, estado);
    });
  } catch (e) {
    Logger.log('No se pudo consultar: ' + e.message);
  }
  guardar(estado);
}

function revisarPartido(p, entrada) {
  const minuto = entrada.fixture.status.elapsed || 0;
  const goles = (entrada.teams.home.goals || 0) + (entrada.teams.away.goals || 0);
  const estado = entrada.status || {};
  if (minuto < MINUTO_DESDE || minuto > MINUTO_HASTA) return;
  if (estado.blocked || estado.stopped || estado.finished) return;

  const datos = estadisticas(entrada.fixture.id);
  p.conCorners = p.conCorners || datos.corners !== null;
  p.expulsion = p.expulsion || datos.rojas;
  if (datos.rojas) return; // con expulsión el cálculo no sirve

  const van = { corners: datos.corners, goles: goles };
  const candidatas = [];
  opciones(entrada).forEach(o => {
    if (van[o.tipo] === null || p[o.tipo] === null || o.cuota < CUOTA_MIN) return;
    const prob = probabilidad(p[o.tipo], minuto, van[o.tipo], o.linea, o.lado);
    if (prob < PROB_MIN) return;
    const texto = (o.lado === 'Over' ? 'Más' : 'Menos') + ' de ' + String(o.linea).replace('.', ',') + ' ' + o.tipo;
    candidatas.push({ valor: prob * o.cuota, prob: prob, texto: texto, cuota: o.cuota, tipo: o.tipo });
  });

  candidatas.sort((a, b) => b.valor - a.valor).forEach(c => {
    if (Date.now() - (p.avisos[c.tipo] || 0) < 15 * MINUTOS) return; // un aviso por mercado cada 15 min
    if (c.prob - 1 / c.cuota > DIFERENCIA_MAX) {
      if (p.descartadas.indexOf(c.texto) < 0) p.descartadas.push(c.texto);
      return;
    }
    const enviado = avisar('⚠️ AVISO DE PRUEBA\n' + p.nombre + ' · minuto ' + minuto + '\n\n' +
      c.texto + ' a ' + c.cuota.toFixed(2) + ' (referencia)\n' +
      'Probabilidad calculada: ' + Math.round(c.prob * 100) + '%\n' +
      'Van ' + van[c.tipo] + ' ' + c.tipo + '\n\nConfirma la cuota en Betplay. No es garantía.');
    if (enviado) p.enviados += 1;
    p.avisos[c.tipo] = Date.now();
  });
}

function terminar(p, estado) {
  estado.plan = estado.plan.filter(x => x.id !== p.id);
  let texto = 'ninguna apuesta cumplió la regla.';
  if (p.enviados) texto = 'te mandé ' + p.enviados + ' aviso(s).';
  else if (p.descartadas.length) texto = 'hubo cuotas que cumplían, pero mi cálculo se alejaba mucho de ellas y no avisé.';
  else if (!p.conCuotas) texto = 'no llegaron cuotas en vivo de ese partido.';
  else if (p.expulsion) texto = 'hubo expulsión y no avisé.';
  else if (!p.conCorners) texto = 'no llegó el dato de corners, y en goles nada cumplió la regla.';
  avisar('🏁 Terminé ' + p.nombre + ': ' + texto);
}


// ---------- partidos del día ----------

function planear(partidos) {
  const equipos = {};
  partidos.forEach(m => {
    const liga = m.LeagueName;
    equipos[liga] = equipos[liga] || {};
    equipos[liga][m.HomeTeam] = true;
    equipos[liga][m.AwayTeam] = true;
  });
  const lista = [];
  pedir('/fixtures?date=' + hoy() + '&timezone=' + ZONA).forEach(f => {
    const idLiga = f.league.id;
    const liga = LIGAS[idLiga];
    if (!liga || ['NS', '1H', 'HT', '2H'].indexOf(f.fixture.status.short) < 0) return;
    const inicio = f.fixture.timestamp * 1000;
    if (Date.now() > inicio + 90 * MINUTOS) return; // ya va muy avanzado
    const nombres = Object.keys(equipos[liga] || {});
    const local = f.teams.home.name, visitante = f.teams.away.name;
    const a = buscarEquipo(local, nombres), b = buscarEquipo(visitante, nombres);
    if (!a || !b) return;
    const p = {
      id: f.fixture.id, nombre: local + ' vs ' + visitante, inicio: inicio,
      orden: PRIORIDAD.indexOf(idLiga) < 0 ? PRIORIDAD.length : PRIORIDAD.indexOf(idLiga),
      avisos: {}, enviados: 0, descartadas: [], sinCuotas: 0,
      conCuotas: false, conCorners: false, expulsion: false,
      corners: esperado(partidos, liga, a, b, 'HC', 'AC'),
      goles: esperado(partidos, liga, a, b, 'FTHG', 'FTAG')
    };
    if (p.corners || p.goles) lista.push(p);
  });
  if (!lista.length) return [];
  const primero = lista.slice().sort((x, y) => x.orden - y.orden || x.inicio - y.inicio)[0];
  // los demás: los de horario más parecido, porque así se gastan menos consultas
  const resto = lista.filter(p => p !== primero)
    .sort((x, y) => Math.abs(x.inicio - primero.inicio) - Math.abs(y.inicio - primero.inicio) || x.orden - y.orden);
  return [primero].concat(resto.slice(0, MAX_PARTIDOS - 1)).sort((x, y) => x.inicio - y.inicio);
}

function enLista(plan) {
  return plan.map(p => '• ' + Utilities.formatDate(new Date(p.inicio), ZONA, 'HH:mm') + ' ' + p.nombre).join('\n');
}


// ---------- nombres de equipos ----------

function normalizar(nombre) {
  return nombre.normalize('NFKD').replace(/[^\x00-\x7F]/g, '').toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(p => p && SOBRAN.indexOf(p) < 0).join(' ');
}

// letras en común entre dos textos, para medir qué tanto se parecen
function comunes(a, b) {
  let largo = 0, finA = 0, finB = 0, antes = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const fila = new Array(b.length + 1).fill(0);
    for (let j = 1; j <= b.length; j++) {
      if (a[i - 1] === b[j - 1]) {
        fila[j] = antes[j - 1] + 1;
        if (fila[j] > largo) { largo = fila[j]; finA = i; finB = j; }
      }
    }
    antes = fila;
  }
  if (!largo) return 0;
  return largo + comunes(a.slice(0, finA - largo), b.slice(0, finB - largo)) + comunes(a.slice(finA), b.slice(finB));
}

/** Ante la duda devuelve null: es mejor no vigilar que usar datos de otro equipo. */
function buscarEquipo(nombre, equipos) {
  const tabla = new Map(equipos.map(e => [normalizar(e), e]));
  const n = normalizar(nombre);
  if (ALIAS.hasOwnProperty(n) && equipos.indexOf(ALIAS[n]) >= 0) return ALIAS[n];
  if (tabla.has(n)) return tabla.get(n);
  const claves = Array.from(tabla.keys());
  const contiene = claves.filter(k => k && (n.indexOf(k + ' ') === 0 || k.indexOf(n + ' ') === 0));
  if (contiene.length === 1) return tabla.get(contiene[0]);
  const cerca = claves.filter(k => 2 * comunes(k, n) / (k.length + n.length) >= 0.86);
  return cerca.length === 1 ? tabla.get(cerca[0]) : null;
}


// ---------- datos y cálculo ----------

function cargarPartidos() {
  const r = descargar(DATOS, {}, 'los datos de partidos');
  if (r.getResponseCode() !== 200) throw new Error('no se pudieron bajar los datos de partidos');
  return JSON.parse(r.getContentText('UTF-8'));
}

function fecha(texto) {
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(texto || '');
  if (m) return Date.UTC(+m[1], m[2] - 1, +m[3]);
  m = /^(\d{2})\/(\d{2})\/(\d{2,4})/.exec(texto || '');
  if (m) return Date.UTC(m[3].length === 2 ? 2000 + Number(m[3]) : +m[3], m[2] - 1, +m[1]);
  return 0;
}

/** Total esperado (corners o goles) del partido, con al menos 5 juegos por equipo. */
function esperado(partidos, liga, local, visitante, colL, colV) {
  const hay = v => v !== null && v !== undefined && v !== '';
  const deLiga = partidos.filter(m => m.LeagueName === liga && hay(m[colL]) && hay(m[colV]));
  if (!deLiga.length) return null;
  const suma = (juegos, col) => juegos.reduce((t, m) => t + Number(m[col]), 0);
  const mediaL = suma(deLiga, colL) / deLiga.length;
  const mediaV = suma(deLiga, colV) / deLiga.length;
  const ultimos = (campo, equipo) => deLiga.filter(m => m[campo] === equipo)
    .sort((a, b) => fecha(a.Date) - fecha(b.Date)).slice(-15);
  const casa = ultimos('HomeTeam', local), fuera = ultimos('AwayTeam', visitante);
  if (casa.length < 5 || fuera.length < 5) return null;
  // con pocos juegos se acerca al promedio de la liga
  const promedio = (juegos, col, media) => (suma(juegos, col) + media * 6) / (juegos.length + 6);
  return (promedio(casa, colL, mediaL) + promedio(fuera, colL, mediaL)) / 2 +
    (promedio(fuera, colV, mediaV) + promedio(casa, colV, mediaV)) / 2;
}

function probabilidad(total, minuto, van, linea, lado) {
  const resto = total * Math.max(0, 90 - minuto) / 90;
  const tope = Math.floor(linea) - van; // máximo que puede pasar para que gane "Menos de"
  let menos = 0;
  if (tope >= 0) {
    let termino = Math.exp(-resto);
    menos = termino;
    for (let i = 1; i <= tope; i++) {
      termino *= resto / i;
      menos += termino;
    }
    menos = Math.min(menos, 1);
  }
  return lado === 'Under' ? menos : 1 - menos;
}

function opciones(entrada) {
  const salida = [];
  (entrada.odds || []).forEach(mercado => {
    const tipo = MERCADOS[mercado.name];
    if (!tipo) return;
    (mercado.values || []).forEach(v => {
      const linea = parseFloat(v.handicap), cuota = parseFloat(v.odd);
      if (isNaN(linea) || isNaN(cuota) || v.suspended) return;
      if ((v.value !== 'Over' && v.value !== 'Under') || linea % 1 !== 0.5) return;
      salida.push({ tipo: tipo, lado: v.value, linea: linea, cuota: cuota });
    });
  });
  return salida;
}

function estadisticas(idPartido) {
  let corners = 0, rojas = false, vistos = 0;
  pedir('/fixtures/statistics?fixture=' + idPartido).forEach(equipo => {
    const valores = {};
    (equipo.statistics || []).forEach(x => { valores[x.type] = x.value; });
    if ('Corner Kicks' in valores) {
      vistos += 1;
      corners += Number(valores['Corner Kicks'] || 0);
    }
    rojas = rojas || Boolean(valores['Red Cards']);
  });
  return { corners: vistos === 2 ? corners : null, rojas: rojas };
}


// ---------- servicios ----------

function descargar(url, opciones, nombre) {
  try {
    return UrlFetchApp.fetch(url, Object.assign({ muteHttpExceptions: true }, opciones));
  } catch (e) {
    // sin el detalle del error: podría traer la clave en la dirección
    throw new Error('no hubo conexión con ' + nombre);
  }
}

function pedir(ruta) {
  const clave = PropertiesService.getScriptProperties().getProperty('CLAVE_FUTBOL').trim();
  const r = descargar(API + ruta, { headers: { 'x-apisports-key': clave } }, 'API-Football');
  const d = JSON.parse(r.getContentText());
  if (d.errors && Object.keys(d.errors).length) throw new Error('API-Football: ' + JSON.stringify(d.errors));
  return d.response || [];
}

function consultasLibres() {
  const r = pedir('/status').requests || {};
  return (r.limit_day || 0) - (r.current || 0);
}

function telegram(metodo, datos) {
  const clave = PropertiesService.getScriptProperties().getProperty('CLAVE_BOT').trim();
  try {
    const r = descargar('https://api.telegram.org/bot' + clave + '/' + metodo,
      { method: 'post', payload: datos }, 'Telegram');
    return JSON.parse(r.getContentText());
  } catch (e) {
    return { ok: false, description: 'no hubo conexión con Telegram' };
  }
}

function avisar(texto) {
  const chat = PropertiesService.getScriptProperties().getProperty('CHAT');
  const r = telegram('sendMessage', { chat_id: chat, text: texto });
  if (!r.ok) Logger.log('No llegó a Telegram: ' + r.description);
  return r.ok;
}

function hoy() {
  return Utilities.formatDate(new Date(), ZONA, 'yyyy-MM-dd');
}

function guardar(estado) {
  PropertiesService.getScriptProperties().setProperty('ESTADO', JSON.stringify(estado));
}
