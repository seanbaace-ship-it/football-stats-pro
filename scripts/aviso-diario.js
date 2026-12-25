// Aviso diario con las cuotas del día, a Telegram y/o a la app gratuita ntfy.
// Lee data/fixtures.json. Sin las variables de envío solo imprime el mensaje.
const fixtures = require('../data/fixtures.json');

const MIN_CUOTA = 1.45; // mismo mínimo que usan las combinadas de la app
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());

// Probabilidad de mercado: se le quita a la cuota el margen de la casa.
function mejorPick(f) {
  const o = f.odds || {};
  const opciones = [];
  if (o.h && o.d && o.a) {
    const total = 1 / o.h + 1 / o.d + 1 / o.a;
    for (const [n, c] of [['Gana ' + f.home, o.h], ['Empate', o.d], ['Gana ' + f.away, o.a]]) opciones.push([n, c, 1 / c / total]);
  }
  if (o.over25 && o.under25) {
    const total = 1 / o.over25 + 1 / o.under25;
    for (const [n, c] of [['Más de 2.5 goles', o.over25], ['Menos de 2.5 goles', o.under25]]) opciones.push([n, c, 1 / c / total]);
  }
  return opciones.filter(x => x[1] >= MIN_CUOTA).sort((a, b) => b[2] - a[2])[0];
}

const picks = fixtures
  .filter(f => f.date === hoy)
  .map(f => ({ f, p: mejorPick(f) }))
  .filter(x => x.p)
  .sort((a, b) => b.p[2] - a.p[2])
  .slice(0, 3);

const linea = ({ f, p }, i) => `${i + 1}. ${f.home} vs ${f.away} (${f.league})\n   ${p[0]} @${p[1].toFixed(2)} · ${Math.round(p[2] * 100)}% estimado`;
const combinada = picks.length < 2 ? '' :
  `\n\n🎯 Combinada de 2 (1 y 2): cuota ${(picks[0].p[1] * picks[1].p[1]).toFixed(2)} · ${Math.round(picks[0].p[2] * picks[1].p[2] * 100)}% de que salga`;
const mensaje = !picks.length
  ? `${hoy}: no hay partidos con cuotas publicadas para hoy.`
  : `⚽ ${hoy}\n\n` + picks.map(linea).join('\n') + combinada + '\n\nEs lo que reflejan las cuotas, no una garantía. +18.';

async function main() {
  console.log(mensaje);
  const { NTFY_TOPIC: topic, TELEGRAM_BOT_TOKEN: token, TELEGRAM_CHAT_ID: chat } = process.env;
  if (!topic && !(token && chat)) return console.log('\n(Sin Telegram ni NTFY_TOPIC: no se envió nada.)');
  if (token && chat) {
    if (!picks.length) console.log('\nSin partidos: no se publica en Telegram.');
    else {
      const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: 'POST', body: new URLSearchParams({ chat_id: chat, text: mensaje }) });
      if (!res.ok) throw new Error('Telegram respondió HTTP ' + res.status);
      console.log('\nEnviado a Telegram.');
    }
  }
  if (topic) {
    const res = await fetch('https://ntfy.sh/' + encodeURIComponent(topic), {
      method: 'POST',
      headers: { Title: 'Football Stats: cuotas de hoy', Tags: 'soccer' },
      body: mensaje
    });
    if (!res.ok) throw new Error('ntfy respondió HTTP ' + res.status);
    console.log('\nAviso enviado.');
  }
}
main().catch(e => { console.error(e.message); process.exit(1); });
