// Loads and validates every data file the site is built from.
// A bad entry fails the build with a message naming the entry, so a typo never ships.
import yaml from 'js-yaml';
import { z } from 'astro/zod';
import talksRaw from '../data/talks.yaml?raw';
import articlesRaw from '../data/articles.yaml?raw';
import ideasRaw from '../data/ideas.yaml?raw';
import speakerRaw from '../data/speaker.yaml?raw';
import topicsRaw from '../data/topics.yaml?raw';
import aboutRaw from '../data/about.yaml?raw';
import siteJson from '../data/site.json';
import ytJson from '../data/generated/youtube.json';
import sessJson from '../data/generated/sessionize.json';
import credlyJson from '../data/generated/credly.json';
import eventsJson from '../data/generated/events.json';

export const site = siteJson;

// ---------- helpers ----------
/** House rule: no em or en dashes anywhere, including text pulled from other sites. */
export function nodash(s: string): string {
  return s
    .replace(/(\d)\s*[\u2013\u2014]\s*(\d)/g, '$1 to $2')
    .replace(/\s*[\u2013\u2014]\s*/g, ', ');
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['\u2019]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2026-11-10" -> "10 Nov 2026", "2026-11" -> "November 2026", "2026" -> "2026" */
export function fmtDate(d: string): string {
  const [y, m, day] = d.split('-');
  if (day) return `${Number(day)} ${MONTHS[Number(m) - 1]} ${y}`;
  if (m) return `${MONTHS_LONG[Number(m) - 1]} ${y}`;
  return y;
}

/** Escapes HTML, then turns [text](url) into links. For short copy in data files. */
export function inlineMd(s: string): string {
  const esc = nodash(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return esc
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
}

function parse(raw: string, file: string): unknown {
  try {
    return yaml.load(raw);
  } catch (e) {
    throw new Error(`${file} is not valid YAML: ${(e as Error).message}`);
  }
}

function check<T extends z.ZodTypeAny>(schema: T, list: unknown, file: string): z.output<T>[] {
  if (!Array.isArray(list)) throw new Error(`${file} must be a list of entries`);
  return list.map((item, i) => {
    const r = schema.safeParse(item);
    if (!r.success) {
      const name = (item as { title?: string })?.title ?? `entry ${i + 1}`;
      const why = r.error.issues.map((x) => `${x.path.join('.') || '(entry)'}: ${x.message}`).join('; ');
      throw new Error(`${file}, "${name}": ${why}`);
    }
    return r.data;
  });
}

const dateStr = z.preprocess(
  (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === 'number' ? String(v) : v),
  z.string().regex(/^\d{4}(-\d{2}(-\d{2})?)?$/, 'use YYYY, YYYY-MM or YYYY-MM-DD'),
);
const optUrl = z.string().url().nullish().transform((v) => v ?? undefined);
const optStr = z.string().nullish().transform((v) => v ?? undefined);

// ---------- generated data (written by scripts/refresh.mjs) ----------
export interface YtVideo { title?: string; published?: string; duration?: number; description?: string }
export interface SessionizeSession { title: string; url?: string; abstract?: string; event?: string }
export interface Badge { name: string; url: string; image: string }
export interface CalEvent { start: string; end?: string; title: string; location?: string; note?: string; url?: string }

const yt = (ytJson as unknown as { videos: Record<string, YtVideo> }).videos ?? {};
const sessions = (sessJson as unknown as { sessions: SessionizeSession[] }).sessions ?? [];
const credly = credlyJson as unknown as { total?: number; badges: Badge[] };
const cal = (eventsJson as unknown as { events: CalEvent[] }).events ?? [];

// ---------- talks ----------
export const TALK_TYPES = ['keynote', 'talk', 'panel', 'webinar', 'podcast', 'workshop'] as const;
export type TalkType = (typeof TALK_TYPES)[number];
export const TYPE_LABEL: Record<TalkType, string> = {
  keynote: 'Keynote', talk: 'Talk', panel: 'Panel', webinar: 'Webinar', podcast: 'Podcast', workshop: 'Workshop',
};
export const TYPE_PLURAL: Record<TalkType, string> = {
  keynote: 'Keynotes', talk: 'Talks', panel: 'Panels', webinar: 'Webinars', podcast: 'Podcasts', workshop: 'Workshops',
};
// ---------- topics (src/data/topics.yaml) ----------
const TopicSchema = z
  .object({
    slug: z.string().regex(/^[a-z0-9-]+$/),
    label: z.string(),
    h1: z.string(),
    seo_title: z.string(),
    description: z.string(),
    card: z.string(),
    intro: z.array(z.string()),
    show_articles: z.boolean().optional(),
  })
  .strict();
export const topics = check(TopicSchema, parse(topicsRaw, 'src/data/topics.yaml'), 'src/data/topics.yaml');
export type Topic = (typeof topics)[number];
export const TOPIC_LABEL: Record<string, string> = Object.fromEntries(topics.map((t) => [t.slug, t.label]));

const TalkSchema = z
  .object({
    title: z.string().min(1),
    event: z.string().min(1),
    date: dateStr,
    type: z.enum(TALK_TYPES),
    video: optUrl,
    thumbnail: optUrl,
    sessionize: optUrl,
    event_url: optUrl,
    repo: optUrl,
    slides: optUrl,
    abstract: optStr,
    co_speakers: z.array(z.string()).nullish().transform((v) => v ?? []),
    topics: z
      .array(z.string().refine((t) => t in TOPIC_LABEL, (t) => ({ message: `unknown topic "${t}"; topics are the slugs in src/data/topics.yaml` })))
      .nullish()
      .transform((v) => v ?? []),
    slug: z.string().regex(/^[a-z0-9-]+$/).nullish().transform((v) => v ?? undefined),
    highlight: z.boolean().nullish().transform((v) => v ?? false),
  })
  .strict();

export type Talk = z.output<typeof TalkSchema> & {
  slug: string;
  /** Title without "Keynote:", "[Keynote]" or "Panel:" in front; the type is shown separately. */
  cleanTitle: string;
  year: string;
  shortTitle: string;
  ytId?: string;
  thumb?: string;
  thumbLarge?: string;
  host?: string;
  yt?: YtVideo;
  sessionizeUrl?: string;
  abstractParas: string[];
  abstractSource?: 'Sessionize' | 'YouTube';
};

const PREFIX = /^\s*(\[(keynote|panel)\]|keynote:|panel:)\s*/i;

function talkSlug(title: string): string {
  const t = title.replace(PREFIX, '');
  const head = t.split(':')[0];
  const base = head.trim().split(/\s+/).length >= 3 ? head : t;
  return slugify(base).split('-').slice(0, 8).join('-');
}

const norm = (s: string) => slugify(s.replace(PREFIX, ''));

function findSession(t: { title: string; sessionize?: string }): SessionizeSession | undefined {
  if (t.sessionize) {
    const byUrl = sessions.find((s) => s.url && s.url.replace(/\/$/, '') === t.sessionize!.replace(/\/$/, ''));
    if (byUrl) return byUrl;
  }
  const n = norm(t.title);
  return sessions.find((s) => norm(s.title) === n);
}

function paragraphs(text: string): string[] {
  return nodash(text)
    .replace(/\r/g, '')
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean);
}

/** YouTube descriptions carry links, hashtags and timestamps. Keep the prose only. */
function cleanDescription(text: string, title?: string): string[] {
  const t = title ? nodash(title).trim() : undefined;
  return paragraphs(text)
    .filter((p) => p !== t && !/https?:\/\//.test(p) && !/^(#\w+\s*)+$/.test(p) && !/^\d{1,2}:\d{2}/.test(p))
    .slice(0, 5);
}

function ytIdOf(url?: string): string | undefined {
  if (!url) return undefined;
  const m = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/(?:embed|live|shorts)\/)([\w-]{11})/);
  return m?.[1];
}

export const talks: Talk[] = (() => {
  const raw = check(TalkSchema, parse(talksRaw, 'src/data/talks.yaml'), 'src/data/talks.yaml');
  const seen = new Map<string, string>();
  return raw.map((t) => {
    const slug = t.slug ?? talkSlug(t.title);
    if (seen.has(slug)) {
      throw new Error(`src/data/talks.yaml: "${t.title}" and "${seen.get(slug)}" both make /talks/${slug}/. Give one of them a slug: field.`);
    }
    seen.set(slug, t.title);
    const ytId = ytIdOf(t.video);
    const v = ytId ? yt[ytId] : undefined;
    const sess = findSession(t);
    let abstractParas: string[] = [];
    let abstractSource: Talk['abstractSource'];
    if (t.abstract) abstractParas = paragraphs(t.abstract);
    else if (sess?.abstract) { abstractParas = paragraphs(sess.abstract); abstractSource = 'Sessionize'; }
    else if (v?.description) {
      abstractParas = cleanDescription(v.description, v.title);
      if (abstractParas.length) abstractSource = 'YouTube';
    }
    let host: string | undefined;
    if (t.video) host = ytId ? 'YouTube' : new URL(t.video).hostname.includes('brighttalk') ? 'BrightTALK' : 'the host site';
    return {
      ...t,
      title: nodash(t.title),
      event: nodash(t.event),
      slug,
      year: t.date.slice(0, 4),
      cleanTitle: nodash(t.title.replace(PREFIX, '')),
      shortTitle: nodash(t.title.replace(PREFIX, '').split(': ')[0]),
      ytId,
      thumb: t.thumbnail ?? (ytId ? `https://i.ytimg.com/vi/${ytId}/mqdefault.jpg` : undefined),
      thumbLarge: t.thumbnail ?? (ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : undefined),
      host,
      yt: v,
      sessionizeUrl: t.sessionize ?? sess?.url,
      abstractParas,
      abstractSource,
    };
  });
})();

export function talkBySlug(slug: string): Talk | undefined {
  return talks.find((t) => t.slug === slug);
}

export function relatedTalks(t: Talk, n = 3): Talk[] {
  return talks
    .filter((o) => o.slug !== t.slug)
    .map((o, i) => ({ o, i, score: o.topics.filter((x) => t.topics.includes(x)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, n)
    .map((x) => x.o);
}

export function talksByYear(list: Talk[] = talks): [string, Talk[]][] {
  const m = new Map<string, Talk[]>();
  for (const t of list) m.set(t.year, [...(m.get(t.year) ?? []), t]);
  return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
}

/** "53" -> "50+" */
export const roundDown = (n: number) => `${Math.floor(n / 10) * 10}+`;

// ---------- articles ----------
const ArticleSchema = z
  .object({ title: z.string().min(1), publication: z.string().min(1), url: z.string().url(), date: dateStr.optional() })
  .strict();
export type Article = z.output<typeof ArticleSchema>;
export const articles: Article[] = check(ArticleSchema, parse(articlesRaw, 'src/data/articles.yaml'), 'src/data/articles.yaml').map(
  (a) => ({ ...a, title: nodash(a.title) }),
);

// ---------- ideas ----------
const IdeaSchema = z
  .object({ title: z.string(), text: z.string(), post: optStr, talk: optStr })
  .strict();
export const ideas = check(IdeaSchema, parse(ideasRaw, 'src/data/ideas.yaml'), 'src/data/ideas.yaml');

// ---------- speaker kit ----------
const SpeakerSchema = z
  .object({
    bios: z.object({ short: z.string(), medium: z.string(), long: z.string() }),
    formats: z.string(),
    logistics: z.array(z.object({ label: z.string(), text: z.string() })),
  })
  .strict();
export const speaker = (() => {
  const r = SpeakerSchema.safeParse(parse(speakerRaw, 'src/data/speaker.yaml'));
  if (!r.success) throw new Error(`src/data/speaker.yaml: ${r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ')}`);
  return r.data;
})();
export const wordCount = (s: string) => s.trim().split(/\s+/).length;

// ---------- badges and calendar ----------
export const badges: Badge[] = (credly.badges ?? []).map((b) => ({ ...b, name: nodash(b.name) }));
export const badgeTotal = credly.total ?? badges.length;

const today = new Date().toISOString().slice(0, 10);
export const upcoming: CalEvent[] = cal
  .filter((e) => (e.end ?? e.start).slice(0, 10) >= today)
  .sort((a, b) => a.start.localeCompare(b.start))
  .map((e) => ({ ...e, title: nodash(e.title), location: e.location && nodash(e.location), note: e.note && nodash(e.note) }));

export const headshot = (w = 900) => `https://drive.google.com/thumbnail?id=${site.headshotDriveId}&sz=w${w}`;

// ---------- derived numbers and helpers for copy ----------
/** CNCF program committees he has sat on, counted from his Credly badges. */
export const pcCount = badges.filter((b) => /program committee/i.test(b.name)).length;

/** Fills {talks}, {articles} and {pc} in copy from the data files. */
export function fill(text: string): string {
  return text
    .replaceAll('{talks}', String(talks.length))
    .replaceAll('{articles}', String(articles.length))
    .replaceAll('{pc}', String(pcCount));
}
export const md = (text: string) => inlineMd(fill(text));

export const joinNames = (names: string[]) => names.join(', ').replace(/, ([^,]*)$/, ' and $1');

const VERB: Record<TalkType, string> = {
  keynote: 'gave this keynote',
  talk: 'gave this talk',
  panel: 'spoke on this panel',
  webinar: 'presented this webinar',
  podcast: 'was a guest on this episode',
  workshop: 'ran this workshop',
};

/** One factual sentence for the top of every talk page, built from its data. */
export function talkIntro(t: Talk): string {
  const verb = t.type === 'keynote' && /panel|roundtable/i.test(t.title) ? 'spoke on this keynote panel' : VERB[t.type];
  const when = t.date.length === 10 ? ` on ${fmtDate(t.date)}` : t.date.length === 7 ? ` in ${fmtDate(t.date)}` : t.event.includes(t.year) ? '' : ` in ${t.year}`;
  const withs = t.co_speakers.length ? `, with ${joinNames(t.co_speakers)}` : '';
  return `${site.person} ${verb} at ${t.event}${when}${withs}.`;
}

export const talksOn = (slug: string) => talks.filter((t) => t.topics.includes(slug));

// ---------- about page ----------
const AboutSchema = z
  .object({
    intro: z.string(),
    now: z.array(z.string()),
    timeline: z.array(z.object({ when: z.string(), where: z.string(), role: z.string(), text: z.string() })),
    community: z.array(z.string()),
    education: z.string(),
    offline: z.string(),
    contact: z.string(),
  })
  .strict();
export const about = (() => {
  const r = AboutSchema.safeParse(parse(aboutRaw, 'src/data/about.yaml'));
  if (!r.success) throw new Error(`src/data/about.yaml: ${r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ')}`);
  return r.data;
})();

/** "Platform Engineering Day - KubeCon + CloudNativeCon Europe 2026" -> "Platform Engineering Day". */
export function eventShort(e: string): string {
  const rules: [RegExp, string][] = [
    [/Platform Engineering Day/i, 'Platform Engineering Day'],
    [/Open Source SecurityCon/i, 'Open Source SecurityCon'],
    [/Cloud Native University/i, 'Cloud Native University'],
    [/KubeCon.*(North America|\bNA\b)/i, 'KubeCon North America'],
    [/KubeCon.*(Europe|\bEU\b)/i, 'KubeCon Europe'],
    [/KubeCon.*India/i, 'KubeCon India'],
    [/BrightTALK/i, 'BrightTALK'],
    [/InfraCloud/i, 'InfraCloud webinars'],
    [/LitmusChaos/i, 'LitmusChaos'],
    [/Cloud Native Hyderabad/i, 'Cloud Native Hyderabad'],
    [/Packt/i, 'Packt'],
    [/podcast/i, 'Podcasts'],
  ];
  for (const [re, name] of rules) if (re.test(e)) return name;
  return e.split(/ - |, /)[0].replace(/\b20\d\d\b/g, '').replace(/\s+/g, ' ').trim();
}

/** Distinct short event names for a topic's talks, most frequent first. */
export function eventsFor(slug: string): string[] {
  const n = new Map<string, number>();
  for (const t of talksOn(slug)) n.set(eventShort(t.event), (n.get(eventShort(t.event)) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
}
