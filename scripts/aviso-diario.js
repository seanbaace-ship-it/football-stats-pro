// Aviso diario al celular (app gratuita ntfy) con las cuotas del día.
// Lee data/fixtures.json. Sin la variable NTFY_TOPIC solo imprime el mensaje.
const fixtures = require('../data/fixtures.json');

const MIN_CUOTA = 1.40; // mismo mínimo que usan las combinadas de la app
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());

function mejorPick(f) {
  const o = f.odds || {};
  return [
    ['Gana ' + f.home, o.h], ['Empate', o.d], ['Gana ' + f.away, o.a],
    ['Más de 2.5 goles', o.over25], ['Menos de 2.5 goles', o.under25]
  ].filter(([, c]) => c >= MIN_CUOTA)
   .sort((a, b) => a[1] - b[1])[0]; // menor cuota = mayor probabilidad implícita
}

const picks = fixtures
  .filter(f => f.date === hoy)
  .map(f => ({ f, p: mejorPick(f) }))
  .filter(x => x.p)
  .sort((a, b) => a.p[1] - b.p[1])
  .slice(0, 3);

const mensaje = !picks.length
  ? `${hoy}: no hay partidos con cuotas publicadas para hoy.`
  : picks.map(({ f, p }, i) =>
      `${i + 1}. ${f.home} vs ${f.away} (${f.league})\n   ${p[0]} @${p[1].toFixed(2)} · ${(100 / p[1]).toFixed(0)}% implícita`
    ).join('\n') + '\n\nEs la probabilidad que reflejan las cuotas, no una garantía.';

async function main() {
  console.log(mensaje);
  const topic = process.env.NTFY_TOPIC;
  if (!topic) return console.log('\n(Sin NTFY_TOPIC: no se envió nada.)');
  const res = await fetch('https://ntfy.sh/' + encodeURIComponent(topic), {
    method: 'POST',
    headers: { Title: 'Football Stats: cuotas de hoy', Tags: 'soccer' },
    body: mensaje
  });
  if (!res.ok) throw new Error('ntfy respondió HTTP ' + res.status);
  console.log('\nAviso enviado.');
}
main().catch(e => { console.error(e.message); process.exit(1); });
