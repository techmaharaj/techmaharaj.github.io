// Cloudflare Worker entry. Static files in dist/ are served directly by Workers static assets;
// only /api/* reaches this script (see run_worker_first in wrangler.jsonc).
import { onRequestPost } from '../functions/api/request.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/request') {
      if (request.method === 'POST') return onRequestPost({ request, env });
      return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } });
    }
    return env.ASSETS.fetch(request);
  },
};
