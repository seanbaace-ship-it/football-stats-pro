// Arma data/estadios.json: estadio, ciudad, coordenadas, capacidad, superficie
// y altitud de cada equipo. Fuentes: Wikidata (CC0) y Open-Meteo (elevación).
// Los estadios cambian poco: ejecutar al empezar cada temporada.
//   node scripts/estadios.js
const fs = require('fs');
const path = require('path');
const RAIZ = path.join(__dirname, '..');
const CACHE = process.env.CACHE_ESTADIOS;
const UA = { 'User-Agent': 'dsbi-estadios/1.0', Accept: 'application/sparql-results+json' };

const PAISES = { // qid de país en Wikidata
  ENG: ['Q145', 'Q21'], SCO: ['Q145', 'Q22'], ESP: ['Q29'], GER: ['Q183'], ITA: ['Q38'], FRA: ['Q142', 'Q235'],
  NED: ['Q55', 'Q29999'], BEL: ['Q31'], POR: ['Q45'], TUR: ['Q43'], GRE: ['Q41']
};
const NOMBRE_PAIS = { ENG: 'Inglaterra', SCO: 'Escocia', ESP: 'España', GER: 'Alemania', ITA: 'Italia', FRA: 'Francia', NED: 'Países Bajos', BEL: 'Bélgica', POR: 'Portugal', TUR: 'Turquía', GRE: 'Grecia' };
function paisDe(liga) {
  if (/scot/i.test(liga)) return 'SCO';
  if (/premier league|championship|league one|league two|national league/i.test(liga)) return 'ENG';
  if (/liga 2|la ?liga|segunda/i.test(liga) && !/bundes|primeira|super/i.test(liga)) return 'ESP';
  if (/bundes/i.test(liga)) return 'GER';
  if (/serie/i.test(liga)) return 'ITA';
  if (/ligue/i.test(liga)) return 'FRA';
  if (/eredivisie/i.test(liga)) return 'NED';
  if (/pro league|b[ée]lg/i.test(liga)) return 'BEL';
  if (/primeira|portug/i.test(liga)) return 'POR';
  if (/lig\b|turk|turqu/i.test(liga)) return 'TUR';
  if (/greece|grec|super league/i.test(liga)) return 'GRE';
  return null;
}

// football-data abrevia muchos nombres.
const ALIAS = require('./estadios-alias.json');

const limpio = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/&/g, ' and ').replace(/[^a-z0-9 ]+/g, ' ')
  .replace(/\b(fc|afc|cf|sc|ac|as|ss|us|ssc|cd|ud|sd|rc|rcd|ca|sv|vfb|vfl|tsg|fsv|bsc|kv|krc|kaa|rsc|sk|jk|gd|sad|calcio|football|futbol|club|association|kulubu|de|the|1|04|05|1846|1899|1900|1907|1909|1910|1913|1919)\b/g, ' ')
  .replace(/\s+/g, ' ').trim();

async function sparql(nombre, consulta) {
  const archivo = CACHE && path.join(CACHE, nombre + '.json');
  if (archivo && fs.existsSync(archivo)) return JSON.parse(fs.readFileSync(archivo, 'utf8'));
  for (let i = 0; i < 4; i++) {
    const r = await fetch('https://query.wikidata.org/sparql', { method: 'POST', headers: { ...UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'query=' + encodeURIComponent(consulta) });
    if (r.ok) {
      const filas = (await r.json()).results.bindings.map(b => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value])));
      if (archivo) fs.writeFileSync(archivo, JSON.stringify(filas));
      return filas;
    }
    console.log('reintento', nombre, r.status);
    await new Promise(s => setTimeout(s, 15000 * (i + 1)));
  }
  throw new Error('Wikidata no respondió: ' + nombre);
}

const qid = u => u.split('/').pop();

(async () => {
  const leer = f => JSON.parse(fs.readFileSync(path.join(RAIZ, 'data', f), 'utf8'));
  const crudo = leer('matches.json'), partidos = Array.isArray(crudo) ? crudo : Object.values(crudo.matches || crudo);
  const fx = leer('fixtures.json'), proximos = Array.isArray(fx) ? fx : fx.fixtures;
  const equipos = new Map();
  for (const m of partidos) if (m.Date >= '2026-07') equipos.set(m.HomeTeam, m.LeagueName);
  for (const f of proximos) for (const t of [f.home, f.away]) equipos.set(t, f.league);

  const clubes = {};
  for (const [pais, qs] of Object.entries(PAISES)) {
    if (pais === 'SCO') continue; // va junto con Inglaterra (mismo país en Wikidata)
    const lista = pais === 'ENG' ? [...new Set([...PAISES.ENG, ...PAISES.SCO])] : qs;
    clubes[pais] = await sparql('clubes-' + pais, `
      SELECT ?c (SAMPLE(?en) AS ?nombre) (GROUP_CONCAT(DISTINCT ?otro; separator="|") AS ?otros) (SAMPLE(?n) AS ?enlaces) WHERE {
        VALUES ?pais { ${lista.map(q => 'wd:' + q).join(' ')} }
        ?c wdt:P31 ?tipo; wdt:P17 ?pais; wdt:P115 ?v; wikibase:sitelinks ?n.
        VALUES ?tipo { wd:Q476028 wd:Q103229495 wd:Q847017 wd:Q20639856 }
        ?c rdfs:label ?en. FILTER(LANG(?en) = "en")
        OPTIONAL { { ?c skos:altLabel ?otro } UNION { ?c rdfs:label ?otro } FILTER(LANG(?otro) IN ("en", "es", "mul")) }
      } GROUP BY ?c`);
    console.log(pais, clubes[pais].length, 'clubes');
  }
  clubes.SCO = clubes.ENG;

  const elegido = {}, faltan = [];
  for (const [equipo, liga] of equipos) {
    const pais = paisDe(liga);
    if (!pais) { faltan.push(equipo + ' [liga sin país: ' + liga + ']'); continue; }
    const buscado = limpio(ALIAS[equipo] || equipo);
    const sirve = c => !/women|femen|reserv|\bu\d\d\b|under-|youth|\bii\b|\bb$/i.test(c.nombre);
    const exacto = c => [c.nombre, ...(c.otros || '').split('|')].some(n => limpio(n) === buscado);
    let cand = clubes[pais].filter(c => sirve(c) && exacto(c));
    if (!cand.length) cand = clubes[pais].filter(c => sirve(c) && (' ' + limpio(c.nombre) + ' ').startsWith(' ' + buscado + ' '));
    cand.sort((a, b) => b.enlaces - a.enlaces);
    if (cand.length) elegido[equipo] = { pais, id: qid(cand[0].c), club: cand[0].nombre };
    else faltan.push(equipo + ' [' + liga + ']');
  }

  // Correcciones comprobadas a mano: equipos o estadios que Wikidata resuelve mal.
  const fijo = require('./estadios-fijos.json');
  for (const [equipo, d] of Object.entries(fijo)) if (d.clubId && equipos.has(equipo))
    elegido[equipo] = { pais: paisDe(equipos.get(equipo)), id: d.clubId, club: d.club };
  const ids = [...new Set(Object.values(elegido).map(e => e.id))];
  const sedes = [];
  for (let i = 0; i < ids.length; i += 120) {
    sedes.push(...await sparql('sedes-' + i + '-' + ids.length, `
      SELECT ?c ?v ?rango ?desde ?hasta ?coord ?cap ?vNombre ?vAlt ?ciudad ?supNombre WHERE {
        VALUES ?c { ${ids.slice(i, i + 120).map(q => 'wd:' + q).join(' ')} }
        ?c p:P115 ?s. ?s ps:P115 ?v; wikibase:rank ?rango. FILTER(?rango != wikibase:DeprecatedRank)
        OPTIONAL { ?s pq:P580 ?desde } OPTIONAL { ?s pq:P582 ?hasta }
        FILTER NOT EXISTS { ?v wdt:P576 ?cerrado }
        OPTIONAL { ?v wdt:P625 ?coord } OPTIONAL { ?v wdt:P1083 ?cap }
        OPTIONAL { ?v rdfs:label ?vNombre. FILTER(LANG(?vNombre) IN ("en", "mul")) }
        OPTIONAL { ?v skos:altLabel ?vAlt. FILTER(LANG(?vAlt) = "en") }
        OPTIONAL { ?v wdt:P131 ?l. ?l rdfs:label ?ciudad. FILTER(LANG(?ciudad) = "es") }
        OPTIONAL { ?v wdt:P765 ?sup. ?sup rdfs:label ?supNombre. FILTER(LANG(?supNombre) = "es") }
      }`));
  }

  const porClub = {};
  for (const s of sedes) (porClub[qid(s.c)] ||= []).push(s);
  const salida = {};
  for (const [equipo, e] of Object.entries(elegido)) {
    const filas = (porClub[e.id] || []).filter(s => !s.hasta && s.coord);
    if (!filas.length) { faltan.push(equipo + ' [sin estadio vigente con coordenadas]'); continue; }
    const preferidas = filas.filter(s => s.rango.endsWith('PreferredRank'));
    const vigentes = (preferidas.length ? preferidas : filas).sort((a, b) => (b.desde || '').localeCompare(a.desde || ''));
    const v = vigentes[0], mismas = filas.filter(s => s.v === v.v);
    const distintas = [...new Set((preferidas.length || v.desde ? [v] : filas).map(s => s.v))];
    const m = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(v.coord);
    const caps = mismas.map(s => +s.cap).filter(x => x > 0);
    salida[equipo] = {
      id: e.id, club: e.club, pais: NOMBRE_PAIS[e.pais], ciudad: v.ciudad || null,
      estadio: v.vNombre || null, otroNombre: mismas.find(s => s.vAlt)?.vAlt || null, estadioId: qid(v.v),
      lat: +(+m[2]).toFixed(4), lon: +(+m[1]).toFixed(4), altitud: null,
      capacidad: caps.length ? Math.max(...caps) : null, superficie: mismas.find(s => s.supNombre)?.supNombre || null,
      // Wikidata lista más de un estadio vigente y no dice cuál es el actual
      dudoso: distintas.length > 1 || undefined
    };
  }
  const conSede = Object.entries(fijo).filter(([equipo, d]) => d.sede && equipos.has(equipo));
  if (conSede.length) {
    const datos = await sparql('fijos-' + conSede.map(x => x[1].sede).join('-'), `
      SELECT ?v ?coord ?cap ?vNombre ?ciudad ?supNombre WHERE {
        VALUES ?v { ${conSede.map(x => 'wd:' + x[1].sede).join(' ')} }
        ?v wdt:P625 ?coord. OPTIONAL { ?v wdt:P1083 ?cap }
        OPTIONAL { ?v rdfs:label ?vNombre. FILTER(LANG(?vNombre) IN ("en", "mul")) }
        OPTIONAL { ?v wdt:P131 ?l. ?l rdfs:label ?ciudad. FILTER(LANG(?ciudad) = "es") }
        OPTIONAL { ?v wdt:P765 ?sup. ?sup rdfs:label ?supNombre. FILTER(LANG(?supNombre) = "es") }
      }`);
    for (const [equipo, d] of conSede) {
      const filas = datos.filter(x => qid(x.v) === d.sede);
      if (!filas.length) continue;
      const m = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(filas[0].coord), caps = filas.map(x => +x.cap).filter(x => x > 0);
      salida[equipo] ||= { id: d.clubId || null, club: d.club || equipo, pais: NOMBRE_PAIS[paisDe(equipos.get(equipo))], altitud: null };
      Object.assign(salida[equipo], { estadio: filas[0].vNombre, otroNombre: null, estadioId: d.sede, ciudad: filas.find(x => x.ciudad)?.ciudad || null,
        lat: +(+m[2]).toFixed(4), lon: +(+m[1]).toFixed(4), capacidad: caps.length ? Math.max(...caps) : null,
        superficie: filas.find(x => x.supNombre)?.supNombre || null, dudoso: d.dudoso, corregido: true });
    }
  }

  for (const [equipo, d] of Object.entries(fijo)) {
    if (d.quitar) delete salida[equipo];
    else if (d.dudoso && salida[equipo]) salida[equipo].dudoso = true;
  }
  const lista = Object.values(salida);
  for (let i = 0; i < lista.length; i += 100) {
    const g = lista.slice(i, i + 100);
    let r;
    for (let intento = 0; intento < 4; intento++) {
      r = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${g.map(x => x.lat)}&longitude=${g.map(x => x.lon)}`);
      if (r.status !== 429) break;
      console.log('Open-Meteo pide esperar…');
      await new Promise(s => setTimeout(s, 65000));
    }
    if (!r.ok) throw new Error('Open-Meteo elevación ' + r.status);
    (await r.json()).elevation.forEach((a, j) => { g[j].altitud = Math.round(a); });
  }

  fs.writeFileSync(path.join(RAIZ, 'data', 'estadios.json'), JSON.stringify({
    consultado: new Date().toLocaleDateString('en-CA'), // fecha local
    fuentes: ['https://www.wikidata.org', 'https://open-meteo.com/en/docs/elevation-api'],
    equipos: salida
  }, null, 1));
  console.log('equipos', equipos.size, '| con estadio', lista.length, '| dudosos', lista.filter(x => x.dudoso).length);
  const sin = [...equipos.keys()].filter(e => !salida[e]);
  console.log('SIN ESTADIO', sin.length, sin.join(' ; '));
})().catch(e => { console.error(e); process.exit(1); });
