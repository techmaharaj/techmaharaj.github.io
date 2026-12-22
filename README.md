# techmaharaj.in

Astro site, built and hosted on Cloudflare Pages. Every list on the site comes from a data file; no page is edited by hand.

| To change | Edit |
|---|---|
| Talks (one entry = one page at `/talks/<slug>/`) | `src/data/talks.yaml` |
| Articles published elsewhere | `src/data/articles.yaml` |
| Blog posts (`/blog/<slug>/`) | `src/content/blog/<slug>.md` |
| Home page idea cards | `src/data/ideas.yaml` |
| Speaker kit bios, topics, logistics | `src/data/speaker.yaml` |
| Social links, booking links, calendar, keys | `src/data/site.json` |

`src/data/generated/*.json` is written by the refresh Action (YouTube, Sessionize, Credly, calendar). Don't edit it by hand.

A talk needs only `title`, `event`, `date` and `type`. Anything else you leave out just hides that section. A typo or an unknown field fails the check Action with the entry's name.

Copy rule: no em or en dashes. The check Action fails if one reaches a built page.
