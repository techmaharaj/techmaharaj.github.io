// Fetches YouTube, Sessionize, Credly and calendar data into src/data/generated/*.json.
// Runs in GitHub Actions (see .github/workflows/refresh.yml). No dependencies: Node 22 only.
//
// Rules:
// - Each source is independent. If one fails, its last good file is kept and the run is flagged.
// - A fetch that comes back suspiciously empty counts as a failure, so a bad fetch never empties a page.
// - A file is rewritten only when its data changed, so quiet days make no commits.
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const GEN = path.join(ROOT, 'src/data/generated');
const site = JSON.parse(await fs.readFile(path.join(ROOT, 'src/data/site.json'), 'utf8'));
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
const problems = [];
const log = (...a) => console.log(...a);
const warn = (msg) => {
  problems.push(msg);
  console.log(`::warning::${msg}`);
};

async function get(url, { json = false, headers = {}, tries = 3 } = {}) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, {
        headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en', ...headers },
        signal: AbortSignal.timeout(20000),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return json ? await r.json() : await r.text();
    } catch (e) {
      last = e;
      await new Promise((res) => setTimeout(res, 1500 * (i + 1)));
    }
  }
  throw new Error(`${url}: ${last?.message ?? last}`);
}

async function readGen(name, fallback) {
  try {
    return JSON.parse(await fs.readFile(path.join(GEN, name), 'utf8'));
  } catch {
    return fallback;
  }
}

/** Writes only if the data (ignoring the timestamp) changed. */
async function writeGen(name, data) {
  const old = await readGen(name, null);
  const strip = (o) => JSON.stringify({ ...o, fetched: null });
  if (old && strip(old) === strip(data)) {
    log(`  ${name}: unchanged`);
    return;
  }
  await fs.writeFile(path.join(GEN, name), JSON.stringify({ ...data, fetched: new Date().toISOString() }, null, 1) + '\n');
  log(`  ${name}: updated`);
}

const decode = (s) =>
  s
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

// ---------- talks.yaml, read with a few regexes so the refresh needs no packages ----------
const talksYaml = await fs.readFile(path.join(ROOT, 'src/data/talks.yaml'), 'utf8');
const talkEntries = talksYaml
  .split(/^- /m)
  .slice(1)
  .map((block) => {
    const field = (k) => block.match(new RegExp(`^(?:  )?${k}:\\s*(.+)$`, 'm'))?.[1]?.trim().replace(/^"(.*)"$/, '$1');
    return { title: field('title'), video: field('video'), sessionize: field('sessionize') };
  });
const ytIds = [
  ...new Set(
    talkEntries
      .map((t) => t.video?.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/(?:embed|live|shorts)\/)([\w-]{11})/)?.[1])
      .filter(Boolean),
  ),
];

// ---------- YouTube ----------
function isoDuration(s) {
  const m = s.match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return undefined;
  const [, d = 0, h = 0, mi = 0, se = 0] = m.map((x) => Number(x ?? 0));
  return d * 86400 + h * 3600 + mi * 60 + se;
}

/** Pulls the JSON object assigned to `name` out of a page, by brace matching. */
function extractJson(html, name) {
  const i = html.indexOf(name);
  if (i < 0) return null;
  const start = html.indexOf('{', i);
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let j = start; j < html.length; j++) {
    const c = html[j];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
    } else if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return JSON.parse(html.slice(start, j + 1));
  }
  return null;
}

async function youtube() {
  log('YouTube');
  const old = await readGen('youtube.json', { videos: {} });
  const videos = {};
  const key = process.env.YT_API_KEY;
  const failed = [];
  let firstError;
  if (key) {
    for (let i = 0; i < ytIds.length; i += 50) {
      const ids = ytIds.slice(i, i + 50);
      try {
        const d = await get(`https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails&id=${ids.join(',')}&key=${key}`, { json: true });
        for (const it of d.items ?? []) {
          videos[it.id] = {
            title: it.snippet.title,
            published: it.snippet.publishedAt?.slice(0, 10),
            duration: isoDuration(it.contentDetails.duration),
            description: it.snippet.description,
          };
        }
      } catch (e) {
        warn(`YouTube API: ${e.message}`);
      }
    }
  } else {
    for (const id of ytIds) {
      try {
        const html = await get(`https://www.youtube.com/watch?v=${id}`, { headers: { Cookie: 'CONSENT=YES+1; SOCS=CAI' } });
        const p = extractJson(html, 'ytInitialPlayerResponse');
        const v = p?.videoDetails;
        if (!v?.title) throw new Error('no player data (consent or bot page)');
        const mf = p.microformat?.playerMicroformatRenderer ?? {};
        videos[id] = {
          title: v.title,
          published: (mf.publishDate ?? mf.uploadDate ?? '').slice(0, 10) || undefined,
          duration: Number(v.lengthSeconds) || undefined,
          description: v.shortDescription,
        };
      } catch (e) {
        failed.push(id);
        firstError ??= e.message;
      }
      await new Promise((r) => setTimeout(r, 400));
    }
  }
  for (const id of ytIds) {
    if (!videos[id] && old.videos?.[id]) videos[id] = old.videos[id]; // keep last good
    if (!videos[id] && !failed.includes(id)) failed.push(id);
  }
  if (failed.length) warn(`YouTube: no fresh data for ${failed.length} of ${ytIds.length} videos (${failed.join(', ')}); kept last good where there was one${firstError ? `. First error: ${firstError}` : ''}${key ? '' : '. Add the YT_API_KEY secret to fix this.'}`);
  if (Object.keys(videos).length === 0 && ytIds.length > 0) throw new Error('YouTube returned nothing at all');
  await writeGen('youtube.json', { videos });
}

// ---------- Sessionize ----------
async function sessionize() {
  log('Sessionize');
  const user = site.sessionizeUser;
  const html = await get(`https://sessionize.com/${user}`);
  const urls = [...new Set([...html.matchAll(new RegExp(`href="(/s/${user}/[^"]+)"`, 'g'))].map((m) => `https://sessionize.com${m[1]}`))];
  // Sessions named in talks.yaml are fetched too, in case the profile page drops one.
  for (const t of talkEntries) if (t.sessionize && !urls.includes(t.sessionize)) urls.push(t.sessionize);
  if (urls.length === 0) throw new Error('no sessions found on the profile page');
  const old = await readGen('sessionize.json', { sessions: [] });
  const sessions = [];
  for (const url of urls) {
    try {
      const page = await get(url);
      const title = page.match(/class="c-s-session-info__name">([\s\S]*?)<\/h1>/)?.[1];
      const abstract = page.match(/class="c-s-session__summary">([\s\S]*?)<\/p>/)?.[1];
      if (!title) throw new Error('no title');
      sessions.push({ title: decode(title), url, abstract: abstract ? decode(abstract) : undefined });
    } catch (e) {
      const prev = old.sessions?.find((s) => s.url === url);
      if (prev) sessions.push(prev);
      warn(`Sessionize: ${url}: ${e.message}${prev ? ' (kept last good)' : ''}`);
    }
  }
  if (sessions.length < (old.sessions?.length ?? 0) / 2) throw new Error(`only ${sessions.length} sessions, had ${old.sessions.length}`);
  await writeGen('sessionize.json', { sessions });
}

// ---------- Credly ----------
const KEEP_BADGE = /co-?chair|keynote|speaker|program committee|ambassador|exam contributor/i;
const FIRST = [/ambassador/i, /co-?chair/i, /keynote/i, /exam contributor/i];

async function credly() {
  log('Credly');
  const all = [];
  let page = 1;
  for (;;) {
    const d = await get(`https://www.credly.com/users/${site.credlyUser}/badges.json?page=${page}`, { json: true });
    all.push(...(d.data ?? []));
    if (!d.metadata?.next_page_url || page >= (d.metadata.total_pages ?? 1)) break;
    page++;
  }
  if (all.length === 0) throw new Error('no badges returned');
  const today = new Date().toISOString().slice(0, 10);
  const rank = (name) => {
    const i = FIRST.findIndex((r) => r.test(name));
    return i < 0 ? FIRST.length : i;
  };
  const badges = all
    .filter((b) => b.public !== false && b.state !== 'revoked')
    .filter((b) => !b.expires_at_date || b.expires_at_date >= today)
    .filter((b) => KEEP_BADGE.test(b.badge_template?.name ?? ''))
    .sort((a, b) => rank(a.badge_template.name) - rank(b.badge_template.name) || (b.issued_at_date ?? '').localeCompare(a.issued_at_date ?? ''))
    .map((b) => ({ name: b.badge_template.name, url: `https://www.credly.com/badges/${b.id}`, image: b.image_url ?? b.badge_template.image_url }));
  if (badges.length === 0) throw new Error('filter left no badges');
  await writeGen('credly.json', { total: all.length, badges });
}

// ---------- Calendar (public ICS) ----------
function parseIcs(text) {
  const lines = text.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
  const events = [];
  let cur = null;
  const un = (s) => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim();
  const toIso = (v) => {
    const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z?))?/);
    if (!m) return undefined;
    return m[4] ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}${m[7] ? 'Z' : ''}` : `${m[1]}-${m[2]}-${m[3]}`;
  };
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') cur = {};
    else if (line === 'END:VEVENT') {
      if (cur?.start && cur.title) events.push(cur);
      cur = null;
    } else if (cur) {
      const i = line.indexOf(':');
      if (i < 0) continue;
      const key = line.slice(0, i).split(';')[0];
      const val = line.slice(i + 1);
      if (key === 'DTSTART') cur.start = toIso(val);
      else if (key === 'DTEND') cur.end = toIso(val);
      else if (key === 'SUMMARY') cur.title = un(val);
      else if (key === 'LOCATION') cur.location = un(val) || undefined;
      else if (key === 'URL') cur.url = val.trim();
      else if (key === 'DESCRIPTION') {
        const d = un(val).replace(/<[^>]+>/g, ' ');
        cur.url ??= d.match(/https?:\/\/\S+/)?.[0];
        const note = d
          .split('\n')
          .map((x) => x.trim().replace(/^Session \d+\.\s*/i, ''))
          .find((x) => x && !/^https?:\/\//.test(x));
        // Only the first two sentences go on the site (time and track); anything after is treated as a private note.
        if (note) cur.note = (note.match(/[^.]+(\.(?=\s|$))?/g) ?? []).slice(0, 2).join('').trim().slice(0, 120);
      } else if (key === 'TRANSP' && val === 'TRANSPARENT') cur.transparent = true;
    }
  }
  return events;
}

async function calendar() {
  log('Calendar');
  if (!site.calendarIcs) {
    log('  no calendarIcs in site.json yet, skipped');
    return;
  }
  const text = await get(site.calendarIcs);
  if (!text.includes('BEGIN:VCALENDAR')) throw new Error('not an ICS file');
  const today = new Date().toISOString().slice(0, 10);
  const events = parseIcs(text)
    .filter((e) => {
      // DTEND of an all-day event is exclusive, so a one-day event on the 24th ends on the 25th.
      const end = e.end ?? e.start;
      return end.slice(0, 10) > today || (e.start.slice(0, 10) >= today);
    })
    .map(({ transparent, ...e }) => e)
    .sort((a, b) => a.start.localeCompare(b.start));
  await writeGen('events.json', { events });
}

// ---------- Headshot (Google Drive) ----------
async function headshot() {
  log('Headshot');
  const r = await fetch(`https://lh3.googleusercontent.com/d/${site.headshotDriveId}=w1600`, {
    headers: { 'User-Agent': UA },
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8;
  if (!isJpeg || buf.length < 20000) throw new Error(`not a JPEG photo (${buf.length} bytes); make sure the Drive file is a JPEG shared with anyone with the link`);
  const file = path.join(GEN, 'headshot.jpg');
  const old = await fs.readFile(file).catch(() => null);
  if (old && old.equals(buf)) return log('  headshot.jpg: unchanged');
  await fs.writeFile(file, buf);
  log('  headshot.jpg: updated');
}

// ---------- run ----------
for (const [name, fn] of [['YouTube', youtube], ['Sessionize', sessionize], ['Credly', credly], ['Calendar', calendar], ['Headshot', headshot]]) {
  try {
    await fn();
  } catch (e) {
    warn(`${name} failed, kept the last good data: ${e.message}`);
  }
}
if (problems.length) {
  console.log(`\n${problems.length} problem(s):\n- ${problems.join('\n- ')}`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    await fs.appendFile(process.env.GITHUB_STEP_SUMMARY, `### Refresh problems\n\n- ${problems.join('\n- ')}\n`);
  }
}
