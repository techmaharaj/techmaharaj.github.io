// JSON-LD for search engines.
import { site, fmtDate, type Talk } from './data';

const BASE = 'https://techmaharaj.in';
export const personId = `${BASE}/#person`;

export function sameAs(): string[] {
  const L = site.links as Record<string, string>;
  return [
    L.linkedin, L.x, L.github, L.youtube, L.instagram, L.blog, L.sessionize, L.credly,
    'https://www.cncf.io/people/ambassadors/?p=atulpriya-sharma',
  ].filter(Boolean);
}

export function personLd(image: string) {
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'Person',
      '@id': personId,
      name: site.person,
      alternateName: [site.alternateName, 'Atul', 'Techmaharaj', 'Atul Maharaj'],
      jobTitle: site.jobTitle,
      worksFor: { '@type': 'Organization', name: site.employer, url: 'https://www.improving.com' },
      url: `${BASE}/`,
      image,
      homeLocation: { '@type': 'Place', name: site.location },
      sameAs: sameAs(),
      knowsAbout: ['Platform engineering', 'Developer relations', 'AI agents on Kubernetes', 'AI governance', 'DevOps', 'Cloud native', 'Kubernetes', 'Developer experience', 'Content strategy', 'Technical content creation', 'Community building'],
      alumniOf: { '@type': 'Organization', name: 'Wipro' },
      award: ['Co-chair, KubeCon + CloudNativeCon India 2025', 'CNCF Ambassador'],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: site.name,
      url: `${BASE}/`,
      author: { '@id': personId },
    },
  ];
}

const author = () => ({ '@type': 'Person', '@id': personId, name: site.person, url: `${BASE}/` });

function isoDuration(sec?: number) {
  if (!sec) return undefined;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `PT${h ? `${h}H` : ''}${m ? `${m}M` : ''}${s}S`;
}

export function talkLd(t: Talk, description: string, url: string) {
  const uploadDate = t.yt?.published ?? (t.date.length === 10 ? t.date : undefined);
  if (t.ytId && uploadDate) {
    return {
      '@context': 'https://schema.org',
      '@type': 'VideoObject',
      name: t.title,
      description,
      thumbnailUrl: [`https://i.ytimg.com/vi/${t.ytId}/hqdefault.jpg`],
      uploadDate,
      duration: isoDuration(t.yt?.duration),
      embedUrl: `https://www.youtube-nocookie.com/embed/${t.ytId}`,
      contentUrl: `https://www.youtube.com/watch?v=${t.ytId}`,
      url,
      creator: author(),
      about: t.event,
    };
  }
  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: t.title,
    description,
    startDate: t.date,
    url,
    location: { '@type': 'Place', name: t.event, address: t.event },
    performer: [author(), ...t.co_speakers.map((name) => ({ '@type': 'Person', name }))],
    organizer: { '@type': 'Organization', name: t.event },
    eventStatus: 'https://schema.org/EventScheduled',
    image: t.thumbLarge ? [t.thumbLarge] : undefined,
    about: `${t.event}, ${fmtDate(t.date)}`,
  };
}

export function postLd(p: { title: string; description: string; date: Date; updated?: Date; tags: string[] }, url: string, image: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: p.title,
    description: p.description,
    datePublished: p.date.toISOString(),
    dateModified: (p.updated ?? p.date).toISOString(),
    author: author(),
    publisher: author(),
    mainEntityOfPage: url,
    url,
    image,
    keywords: p.tags.join(', ') || undefined,
  };
}
