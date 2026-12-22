import type { APIRoute } from 'astro';
import { speaker } from '../../lib/data';

export function getStaticPaths() {
  return (['short', 'medium', 'long'] as const).map((length) => ({ params: { length } }));
}

export const GET: APIRoute = ({ params }) => {
  const text = speaker.bios[params.length as 'short' | 'medium' | 'long'];
  return new Response(text + '\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
