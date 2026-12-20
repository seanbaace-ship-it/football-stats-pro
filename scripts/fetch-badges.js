// Descarga los escudos de los equipos de las 17 ligas configuradas, del lado
// del servidor (ESPN no manda cabeceras CORS, por eso fallaba en el navegador
// -- ahi si se puede llamar directo, sin restriccion). Guarda un solo mapa
// nombre -> URL del escudo en data/badges.json, para que la app haga un unico
// fetch en vez de una llamada en vivo por cada equipo que se muestra.

const fs = require('fs');
const path = require('path');

// Mismos slugs que ESPN_LEAGUE_SLUG en FootballStatsPro_v14.html -- si se
// agrega una liga alla, agregarla tambien aqui.
const ESPN_LEAGUE_SLUG = {
  'Premier League':'eng.1','Championship':'eng.2','League One':'eng.3','League Two':'eng.4',
  'La Liga':'esp.1','Bundesliga':'ger.1','2. Bundesliga':'ger.2','Serie A':'ita.1',
  'Ligue 1':'fra.1','Ligue 2':'fra.2','Eredivisie':'ned.1','Pro League Bélgica':'bel.1',
  'Scottish Premiership':'sco.1','Primeira Liga':'por.1','Süper Lig':'tur.1',
  'Super League Grecia':'gre.1','National League':'eng.5',
  // Solo para escudos: divisiones que aparecen en próximos partidos
  'Segunda División':'esp.2','Serie B':'ita.2','Scottish Championship':'sco.2','Scottish League One':'sco.3','Scottish League Two':'sco.4'
};

function normTeamName(name) {
  return (name || '').trim().replace(/\bFC\b|\bAFC\b|\bCF\b|\bSC\b|\bAC\b|\bAS\b/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

// Nombres como los escribe football-data.co.uk -> como los llama ESPN.
const ALIAS = {"Man United": "manchester united", "Nott'm Forest": "nottingham forest", "Tottenham": "tottenham hotspur", "Lincoln": "lincoln city", "Norwich": "norwich city", "Oxford": "oxford united", "Peterboro": "peterborough united", "Burton": "burton albion", "Sheffield Weds": "sheffield wednesday", "Salford": "salford city", "York": "minstermen", "Bristol Rvs": "bristol rovers", "Alaves": "alavés", "Vallecano": "rayo vallecano", "Santander": "racing santander", "Espanol": "espanyol", "La Coruna": "deportivo", "Ath Madrid": "atlético madrid", "Malaga": "málaga", "Sociedad": "real sociedad", "Ath Bilbao": "athletic club", "Celta": "celta vigo", "FC Koln": "cologne", "M'gladbach": "borussia mönchengladbach", "Ein Frankfurt": "eintracht frankfurt", "Karlsruhe": "karlsruher", "Braunschweig": "tsv eintracht braunschweig", "Nurnberg": "1. nürnberg", "Dresden": "dynamo dresden", "St Pauli": "st. pauli", "Inter": "internazionale", "Paris SG": "paris saint-germain", "Clermont": "clermont foot", "Dijon": "dijon fco", "Rodez": "rodez aveyron", "Laval": "stade laval", "St Etienne": "saint-étienne", "Nijmegen": "nec nijmegen", "For Sittard": "fortuna sittard", "Den Haag": "ado den haag", "Zwolle": "pec zwolle", "Kortrijk": "kv kortrijk", "Standard": "standard liege", "St Truiden": "sint-truidense", "St. Gilloise": "union st.-gilloise", "Gent": "kaa gent", "Mechelen": "kv mechelen", "Charleroi": "royal charleroi", "Waregem": "zulte-waregem", "RAAL La Louviere": "raal la louvière", "Beveren": "waasland-beveren", "Guimaraes": "vitória de guimaraes", "Sp Lisbon": "sporting cp", "Academico Viseu": "académico de viseu", "Sp Braga": "braga", "Corum": "çorum fk", "Rizespor": "caykur rizespor", "Buyuksehyr": "istanbul basaksehir", "Amedspor": "amed sfk", "Erzurumspor": "erzurum bb", "Goztep": "goztepe", "AEK": "aek athens", "Olympiakos": "olympiacos", "Levadeiakos": "levadiakos", "Asteras Tripolis": "asteras tripoli", "Southend": "southend united", "Sutton": "sutton united", "Queens Park": "queen's park", "Raith Rvs": "raith rovers", "Inverness C": "inverness caledonian thistle", "Queen of Sth": "queen of the south", "Sabadell": "cd sabadell", "Sociedad B": "real sociedad ii", "Cordoba": "córdoba", "Almeria": "almería", "Oviedo": "real oviedo", "Cadiz": "cádiz", "Sp Gijon": "sporting gijón", "Castellon": "castellón", "Celta B": "rc celta fortuna"};

async function main() {
  const badges = {}; // clave normalizada -> url del logo
  let totalTeams = 0;

  for (const [league, slug] of Object.entries(ESPN_LEAGUE_SLUG)) {
    try {
      const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/teams?limit=100`);
      if (!res.ok) { console.log(`✗ ${league}: HTTP ${res.status}`); continue; }
      const data = await res.json();
      const teams = (data.sports?.[0]?.leagues?.[0]?.teams || []).map(x => x.team);
      for (const t of teams) {
        const logo = t.logos?.[0]?.href;
        if (!logo) continue;
        // varias llaves por equipo para maximizar coincidencias con los
        // nombres que trae football-data.co.uk (que no siempre son iguales)
        for (const nameVariant of [t.displayName, t.shortDisplayName, t.name, t.nickname]) {
          if (!nameVariant) continue;
          const key = normTeamName(nameVariant);
          if (key && !badges[key]) badges[key] = logo;
        }
        totalTeams++;
      }
      console.log(`✓ ${league}: ${teams.length} equipos`);
    } catch (e) {
      console.log(`✗ ${league}: ${e.message}`);
    }
  }

  for (const [corto, espn] of Object.entries(ALIAS)) {
    const logo = badges[normTeamName(espn)];
    if (logo) badges[normTeamName(corto)] = logo;
    else console.log(`sin escudo para el alias ${corto}`);
  }

  const outDir = path.resolve(__dirname, '..', 'data');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'badges.json'), JSON.stringify(badges));
  console.log(`\nTotal: ${Object.keys(badges).length} llaves de nombre para ${totalTeams} equipos.`);
}

main().catch(e => { console.error(e); process.exit(1); });
