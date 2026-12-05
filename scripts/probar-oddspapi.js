// Ejecuta el mismo bloque de cuotas automáticas de la app contra OddsPapi real.
// Gasta unas 6 consultas. No imprime la clave ni direcciones que la contengan.
const fs = require('fs');
const path = require('path');
const raiz = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
const trozo = (desde, hasta) => html.slice(html.indexOf(desde), html.indexOf(hasta));
const bloque = trozo('// ── INICIO CUOTAS AUTOMATICAS', '// ── FIN CUOTAS AUTOMATICAS');
const horaLocal = trozo('function aHoraLocal(f)', '// Filtros de liga, fecha y hora');
const { bajarCuotas, aHoraLocal } = new Function(bloque + horaLocal + 'return { bajarCuotas, aHoraLocal };')();

async function main() {
  const key = process.env.ODDSPAPI_KEY;
  if (!key) throw new Error('Falta el secreto ODDSPAPI_KEY');
  const fixtures = JSON.parse(fs.readFileSync(path.join(raiz, 'data', 'fixtures.json'))).map(aHoraLocal);
  const r = await bajarCuotas(fixtures, 'Betplay', key, null);
  console.log(`Mercados reconocidos: ${Object.keys(r.defs.mercados).length}`);
  console.log(`Partidos de la app encontrados en OddsPapi: ${r.pedidos}`);
  console.log(`Partidos con cuota de Betplay: ${r.partidos} · cuotas: ${Object.keys(r.cuotas).length}`);
  const porTipo = {};
  for (const k of Object.keys(r.cuotas)) {
    const tipo = k.split('|')[3].replace(/Gana .*/, 'Gana');
    porTipo[tipo] = (porTipo[tipo] || 0) + 1;
  }
  console.log(porTipo);
  Object.entries(r.cuotas).slice(0, 12).forEach(([k, v]) => console.log(`  ${k} @${v}`));
}

main().catch(e => { console.error('Error:', e.message); process.exit(1); });
