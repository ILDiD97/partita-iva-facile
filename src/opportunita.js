// Cerca annunci di lavoro su fonti pubbliche che lo permettono (API o feed ufficiali).
// Restituisce tutti gli annunci normalizzati; il filtro per parole chiave lo fa l'app.
// Fonti: Mastodon gamedev.place, Hacker News (Algolia), Remotive, Remote OK, We Work Remotely.
// Remotive e Remote OK chiedono di citarli come fonte e di linkare l'annuncio: l'app lo fa.

const UA = 'partita-iva-facile (app desktop; https://github.com/ILDiD97/partita-iva-facile)';
const GIORNI_MAX = 45; // annunci più vecchi non interessano

async function prendi(url, tipo = 'json') {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: tipo === 'json' ? 'application/json' : 'application/rss+xml, text/xml' }, signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return tipo === 'json' ? await r.json() : await r.text();
  } finally { clearTimeout(t); }
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#x27': "'", '#x2F': '/' };
function testo(html) {
  return String(html ?? '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<(br|\/p|\/li|\/div|\/h\d)[^>]*>/gi, '\n').replace(/<\/?(p|li|div|ul|ol|h\d)[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, '') // i tag in linea (link, hashtag) non spezzano le parole
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => ENT[e] ?? (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : m))
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}
const breve = (s, n = 600) => (s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s);
const recente = d => Date.now() - new Date(d).getTime() < GIORNI_MAX * 864e5;

async function mastodon() {
  const tag = ['gamedevjobs', 'gamejobs', 'hiring', 'unityjobs', 'godotjobs'];
  const liste = await Promise.all(tag.map(t => prendi(`https://mastodon.gamedev.place/api/v1/timelines/tag/${t}?limit=40`).catch(() => [])));
  return liste.flat().map(s => {
    const corpo = testo(s.content);
    return {
      id: 'mastodon:' + s.uri, fonte: 'Mastodon', fonteUrl: 'https://mastodon.gamedev.place',
      titolo: breve(corpo.split('\n')[0], 120), testo: breve(corpo), url: s.url || s.uri,
      data: s.created_at, autore: s.account?.acct || '',
    };
  });
}

async function hackerNews() {
  // thread mensili "Freelancer? Seeking freelancer?" e "Who is hiring?"
  const storie = await prendi('https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=6');
  const ultime = {};
  for (const h of storie.hits) {
    const tipo = /freelancer/i.test(h.title) ? 'freelance' : /who is hiring/i.test(h.title) ? 'hiring' : null;
    if (tipo && !ultime[tipo]) ultime[tipo] = h;
  }
  const out = [];
  for (const [tipo, s] of Object.entries(ultime)) {
    for (const q of ['unity', 'godot', 'game developer', 'unreal']) {
      const r = await prendi(`https://hn.algolia.com/api/v1/search?tags=comment,story_${s.objectID}&query=${encodeURIComponent(q)}&hitsPerPage=30`).catch(() => ({ hits: [] }));
      for (const c of r.hits) {
        if (c.parent_id !== +s.objectID) continue; // solo gli annunci, non le risposte
        const corpo = testo(c.comment_text);
        if (tipo === 'freelance' && !/seeking freelancer/i.test(corpo.slice(0, 60))) continue; // salta chi offre lavoro come noi
        out.push({
          id: 'hn:' + c.objectID, fonte: 'Hacker News', fonteUrl: 'https://news.ycombinator.com',
          titolo: breve(corpo.split('\n')[0], 120), testo: breve(corpo), url: `https://news.ycombinator.com/item?id=${c.objectID}`,
          data: c.created_at, autore: c.author,
        });
      }
    }
  }
  return out;
}

async function remotive() {
  const ricerche = ['unity', 'godot', 'game developer'];
  const liste = await Promise.all(ricerche.map(q => prendi(`https://remotive.com/api/remote-jobs?search=${encodeURIComponent(q)}&limit=50`).then(r => r.jobs || []).catch(() => [])));
  return liste.flat().map(j => ({
    id: 'remotive:' + j.id, fonte: 'Remotive', fonteUrl: 'https://remotive.com',
    titolo: `${j.title} — ${j.company_name}`, testo: breve(testo(j.description)), url: j.url,
    data: j.publication_date, autore: j.company_name, tipo: j.job_type,
  }));
}

async function remoteOk() {
  const r = await prendi('https://remoteok.com/api');
  return r.filter(j => j.id && j.position).map(j => ({
    id: 'remoteok:' + j.id, fonte: 'Remote OK', fonteUrl: 'https://remoteok.com',
    titolo: `${j.position} — ${j.company}`, testo: breve(testo(j.description)) + (j.tags?.length ? `\nTag: ${j.tags.join(', ')}` : ''),
    url: j.url, data: j.date, autore: j.company,
  }));
}

async function weWorkRemotely() {
  const xml = await prendi('https://weworkremotely.com/categories/remote-programming-jobs.rss', 'xml').catch(() =>
    prendi('https://weworkremotely.com/remote-jobs.rss', 'xml'));
  const campo = (it, k) => (it.match(new RegExp(`<${k}[^>]*>([\\s\\S]*?)</${k}>`)) || [])[1] || '';
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, it]) => {
    const link = testo(campo(it, 'link')) || testo(campo(it, 'guid'));
    return {
      id: 'wwr:' + link, fonte: 'We Work Remotely', fonteUrl: 'https://weworkremotely.com',
      titolo: testo(campo(it, 'title')), testo: breve(testo(campo(it, 'description'))), url: link,
      data: new Date(testo(campo(it, 'pubDate'))).toISOString(), autore: '',
    };
  });
}

const FONTI = { Mastodon: mastodon, 'Hacker News': hackerNews, Remotive: remotive, 'Remote OK': remoteOk, 'We Work Remotely': weWorkRemotely };

async function cercaOpportunita() {
  const esiti = await Promise.allSettled(Object.values(FONTI).map(f => f()));
  const annunci = [], stato = {};
  Object.keys(FONTI).forEach((nome, i) => {
    const e = esiti[i];
    if (e.status === 'fulfilled') { stato[nome] = e.value.length; annunci.push(...e.value); }
    else stato[nome] = 'errore: ' + (e.reason?.message || e.reason);
  });
  const visti = new Set();
  const puliti = annunci.filter(a => a.url && /^https:\/\//.test(a.url) && a.data && recente(a.data) && !visti.has(a.id) && visti.add(a.id));
  return { annunci: puliti, stato, quando: new Date().toISOString() };
}

module.exports = { cercaOpportunita };

if (require.main === module) {
  cercaOpportunita().then(r => {
    console.log(r.stato);
    const k = /unity|godot|game ?dev|unreal/i;
    r.annunci.filter(a => k.test(a.titolo + ' ' + a.testo)).slice(0, 15).forEach(a => console.log(`[${a.fonte}] ${a.data.slice(0, 10)} ${a.titolo}`));
  });
}
