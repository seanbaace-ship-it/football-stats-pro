// Prueba qué cuotas de Betplay/Rushbet entrega OddsPapi. Gasta unas 5 consultas.
// Nunca imprime la clave ni direcciones que la contengan (los registros son públicos).
const KEY = process.env.ODDSPAPI_KEY;
const CASAS = ['betplay', 'rushbet.co'];
const LIGAS = ['England|Premier League', 'Spain|LaLiga', 'Italy|Serie A', 'Germany|Bundesliga', 'France|Ligue 1', 'England|Championship', 'Colombia|'];
const espera = ms => new Promise(r => setTimeout(r, ms));

async function pedir(ruta, params = {}) {
  await espera(2500);
  const url = new URL('https://api.oddspapi.io/v4/' + ruta);
  Object.entries({ ...params, apiKey: KEY }).forEach(([k, v]) => url.searchParams.set(k, v));
  const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
  const cuerpo = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${ruta}: HTTP ${r.status} ${cuerpo?.error?.code || ''}`);
  return cuerpo;
}

async function main() {
  if (!KEY) throw new Error('Falta el secreto ODDSPAPI_KEY');

  const cuenta = await pedir('account'); // no gasta cuota; contiene la clave, no imprimir entera
  for (const s of (cuenta.subscriptions || []).filter(s => s.is_active)) {
    console.log(`Plan: ${s.request_count}/${s.request_limit} consultas usadas`);
    const casas = Object.keys(s.bookmakers || {});
    console.log(`Casas del plan: ${casas.length}`, CASAS.map(c => `${c}=${casas.includes(c) ? 'sí' : 'no figura'}`).join(' '));
  }

  const ahora = Date.now();
  const iso = t => new Date(t).toISOString().slice(0, 19) + 'Z';
  const partidos = await pedir('fixtures', { sportId: 10, from: iso(ahora + 3 * 3600e3), to: iso(ahora + 4 * 86400e3), hasOdds: true, bookmakers: CASAS.join(',') });
  console.log(`\nPartidos con cuotas de esas casas (4 días): ${partidos.length}`);
  const orden = f => { const i = LIGAS.findIndex(l => { const [pais, liga] = l.split('|'); return f.categoryName === pais && (!liga || f.tournamentName === liga); }); return i < 0 ? 99 : i; };
  const elegidos = partidos.filter(f => !/women|U\d\d|esoccer|virtual|simulated/i.test(`${f.categoryName} ${f.tournamentName} ${f.participant1Name}`))
    .sort((a, b) => orden(a) - orden(b)).slice(0, 3);
  if (!elegidos.length) return;

  const mercados = new Map((await pedir('markets')).filter(m => m.sportId === 10).map(m => [String(m.marketId), m]));

  for (const f of elegidos) {
    console.log(`\n=== ${f.participant1Name} vs ${f.participant2Name} | ${f.categoryName} ${f.tournamentName} | ${f.startTime}`);
    const odds = await pedir('odds', { fixtureId: f.fixtureId, bookmakers: CASAS.join(',') });
    for (const casa of CASAS) {
      const dato = odds.bookmakerOdds?.[casa];
      if (!dato) { console.log(`  ${casa}: sin datos`); continue; }
      const lineas = Object.entries(dato.markets || {}).map(([id, m]) => {
        const def = mercados.get(id) || {};
        const precios = Object.entries(m.outcomes || {}).map(([oid, o]) => {
          const p = o.players?.['0'];
          const nombre = def.outcomes?.find(x => String(x.outcomeId) === oid)?.outcomeName || oid;
          return p && p.active !== false ? `${nombre}@${p.price}` : null;
        }).filter(Boolean);
        return { nombre: def.marketName || id, linea: def.handicap, periodo: def.period, precios };
      }).filter(x => x.precios.length);
      console.log(`  ${casa}: ${lineas.length} líneas de mercado`);
      console.log('    Mercados:', [...new Set(lineas.map(x => x.nombre))].join(' ; '));
      lineas.filter(x => /corner|booking|card|shot|foul|both teams|^full time result|^over under full time/i.test(x.nombre))
        .filter(x => !/over under full time/i.test(x.nombre) || /corner|booking|card|shot|foul/i.test(x.nombre) || x.linea === 2.5)
        .slice(0, 60)
        .forEach(x => console.log(`    - ${x.nombre} [${x.linea} ${x.periodo}] ${x.precios.slice(0, 4).join('  ')}`));
    }
  }

  const fin = await pedir('account');
  for (const s of (fin.subscriptions || []).filter(s => s.is_active)) console.log(`\nConsultas usadas: ${s.request_count}/${s.request_limit}`);
}

main().catch(e => { console.error('Error:', e.message); process.exit(1); });
