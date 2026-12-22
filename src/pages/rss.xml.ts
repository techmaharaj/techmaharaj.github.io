import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { site } from '../lib/data';
import { getPosts } from '../lib/blog';

export async function GET(context: APIContext) {
  const posts = await getPosts();
  return rss({
    title: `${site.name} blog`,
    description: `Posts by ${site.person} on platform engineering, AI agents on Kubernetes and developer relations.`,
    site: context.site ?? 'https://techmaharaj.in',
    items: posts.map((p) => ({
      title: p.data.title,
      description: p.data.description,
      pubDate: p.data.date,
      link: `/blog/${p.id}/`,
      categories: p.data.tags,
    })),
  });
}
