// Trova a chi scrivere per un annuncio: un'email nel testo, oppure l'email pubblica dello studio sul suo sito.
// Il sito si ricava dai link dentro l'annuncio o dal nome dello studio, ma solo se la pagina porta davvero quel nome.
const UA = 'partita-iva-facile (app desktop; https://github.com/ILDiD97/partita-iva-facile)';

async function pagina(url) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(8000), redirect: 'follow' });
    if (!r.ok || !/html/i.test(r.headers.get('content-type') || '')) return null;
    return { url: r.url, html: (await r.text()).slice(0, 600000) };
  } catch (_) { return null; }
}

const RE_EMAIL = /[a-z0-9][a-z0-9._%+-]*@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}/gi;
const FALSE = /\.(png|jpe?g|gif|svg|webp|css|js)$|example\.|sentry|wixpress|domain\.com|email\.com|yourname|@2x|noreply|no-reply|donotreply|privacy|gdpr|legal|abuse|dpo@|unsubscribe|press@|media@|billing|invoice|sales@|support@|security@/i;
// prima gli indirizzi per il lavoro, poi quelli generici
const PREF = [/^(jobs|careers?|hiring|recruit\w*|talent|hr|work|join|lavora\w*|cv)@/i, /^(hello|hi|info|contact\w*|team|studio|office|business|contatti)@/i];
const rango = e => { const i = PREF.findIndex(r => r.test(e)); return i < 0 ? PREF.length : i; };

function emailDa(testo) {
  const dec = String(testo).replace(/&#64;|\s*\[at\]\s*|\s*\(at\)\s*/gi, '@').replace(/%40/g, '@');
  return [...new Set((dec.match(RE_EMAIL) || []).map(e => e.toLowerCase()).filter(e => !FALSE.test(e)))];
}
const dominio = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (_) { return ''; } };
const radice = d => d.split('.').slice(-2).join('.');

// siti che non sono lo studio: bacheche, social, sistemi di candidatura
const ESTERNI = /himalayas|remotive|remoteok|weworkremotely|linkedin|twitter|x\.com|facebook|instagram|youtube|youtu\.be|tiktok|discord|reddit|mastodon|ycombinator|github|gitlab|steam|itch\.io|greenhouse|lever\.co|workable|ashbyhq|bamboohr|recruitee|personio|smartrecruiters|teamtailor|breezy|jobvite|workday|indeed|glassdoor|google|apple\.com|bit\.ly|notion\.so|typeform|forms\.gle|calendly|wikipedia|medium\.com|substack/i;

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
// la pagina è davvero dello studio? il nome deve comparire nel titolo o nel nome del sito
function eDelloStudio(html, studio) {
  const n = norm(studio.replace(/\b(inc|ltd|llc|gmbh|srl|s\.r\.l|sa|ab|oy|bv)\b\.?/gi, '')); // nome completo, "Prism Studio" e non solo "Prism"
  if (n.length < 3) return false;
  const t = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '';
  const og = (html.match(/property=["']og:site_name["'][^>]*content=["']([^"']+)/i) || [])[1] || '';
  return norm(t + ' ' + og).includes(n);
}

function sitiCandidati(annuncio) {
  const dalTesto = (annuncio.links || []).concat((annuncio.testo.match(/https?:\/\/[^\s)<>"']+|\bwww\.[a-z0-9-]+\.[a-z.]{2,}/gi) || []))
    .map(u => (/^www\./i.test(u) ? 'https://' + u : u)).filter(u => dominio(u) && !ESTERNI.test(dominio(u)));
  const studio = annuncio.studio || '';
  const base = norm(studio.replace(/\b(inc|ltd|llc|gmbh|srl|sa)\b\.?/gi, ''));
  const indovinati = base.length >= 3 ? ['.com', '.io', '.games', '.studio', '.gg', '.org', '.it'].map(t => `https://${base}${t}`) : [];
  return { dalTesto: [...new Set(dalTesto.map(u => 'https://' + dominio(u)))].slice(0, 3), indovinati };
}

async function emailDalSito(origine) {
  const trovate = new Map();
  const percorsi = ['', '/contact', '/contacts', '/contact-us', '/careers', '/jobs', '/about', '/contatti', '/lavora-con-noi'];
  for (const p of percorsi) {
    const pg = await pagina(origine + p);
    if (!pg) continue;
    const mailto = [...pg.html.matchAll(/mailto:([^"'?\s>]+)/gi)].map(m => decodeURIComponent(m[1]));
    for (const e of emailDa(mailto.join(' ') + ' ' + pg.html.replace(/<script[\s\S]*?<\/script>/gi, ''))) if (!trovate.has(e)) trovate.set(e, pg.url);
    const migliori = [...trovate.keys()].filter(e => radice(e.split('@')[1]) === radice(dominio(origine)));
    if (migliori.some(e => rango(e) === 0)) break; // trovato un indirizzo per il lavoro: basta così
  }
  // solo indirizzi dello stesso dominio del sito: un'email di un altro dominio potrebbe essere di chiunque
  const ok = [...trovate.keys()].filter(e => radice(e.split('@')[1]) === radice(dominio(origine))).sort((a, b) => rango(a) - rango(b));
  return ok[0] ? { email: ok[0], pagina: trovate.get(ok[0]) } : null;
}

async function trovaContatto(annuncio) {
  const nelTesto = emailDa(annuncio.titolo + '\n' + annuncio.testo).sort((a, b) => rango(a) - rango(b));
  if (nelTesto.length) return { email: nelTesto[0], origine: "scritta nell'annuncio" };
  const { dalTesto, indovinati } = sitiCandidati(annuncio);
  for (const s of dalTesto) {
    const r = await emailDalSito(s);
    if (r) return { email: r.email, origine: `trovata su ${dominio(r.pagina)}`, pagina: r.pagina };
  }
  if (annuncio.studio) {
    for (const s of indovinati) {
      const pg = await pagina(s);
      if (!pg || !eDelloStudio(pg.html, annuncio.studio)) continue;
      const r = await emailDalSito('https://' + dominio(pg.url));
      if (r) return { email: r.email, origine: `trovata su ${dominio(r.pagina)} (sito ricavato dal nome dello studio)`, pagina: r.pagina };
    }
  }
  return null;
}

module.exports = { trovaContatto, emailDa };
