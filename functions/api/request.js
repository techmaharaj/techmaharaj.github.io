// POST /api/request, called from worker/index.js (works as a Pages Function too).
// Checks the honeypot and Turnstile, validates the fields, then hands the request to the
// Google Apps Script web app, which adds a Sheet row and sends both emails.
// Worker variables and secrets: TURNSTILE_SECRET, REQUEST_WEBHOOK, REQUEST_TOKEN.

const LIMITS = {
  name: 120, email: 200, org: 200, website: 300, kind: 80, topic: 80,
  date_start: 10, date_end: 10, format: 40, audience: 40, budget: 80, message: 4000, variant: 10,
};
const LABELS = {
  name: 'your name', email: 'your email', org: 'the event or company', kind: 'what you are looking for',
  topic: 'a topic', date_start: 'the date', format: 'in person or virtual', audience: 'the expected audience',
  budget: 'travel and honorarium', message: 'a few lines in "Anything else"',
};
const ALWAYS = ['name', 'email', 'org', 'kind', 'topic', 'message'];
const EVENT = ['date_start', 'format', 'audience', 'budget'];
const EMAIL = /^[^\s@<>()]+@[^\s@<>()]+\.[A-Za-z]{2,}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const fmt = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export async function onRequestPost({ request, env }) {
  const wantsJson = (request.headers.get('accept') || '').includes('application/json');
  const reply = (ok, message, status = ok ? 200 : 400) =>
    wantsJson
      ? Response.json({ ok, message }, { status })
      : new Response(page(ok, message), { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });

  let data;
  try {
    const ct = request.headers.get('content-type') || '';
    data = ct.includes('application/json') ? await request.json() : Object.fromEntries(await request.formData());
  } catch {
    return reply(false, 'That request could not be read. Please try again.');
  }

  // Bots fill every field, people never see this one. Pretend it worked.
  if (data.company_url) return reply(true, 'Thanks, your request is in.');

  if (!env.TURNSTILE_SECRET || !env.REQUEST_WEBHOOK || !env.REQUEST_TOKEN) {
    return reply(false, 'The form is not switched on yet. Please try again a little later.', 503);
  }

  const ip = request.headers.get('CF-Connecting-IP') || '';
  const token = data['cf-turnstile-response'] || '';
  if (!token) return reply(false, 'Please complete the spam check and send again.');
  const check = new FormData();
  check.append('secret', env.TURNSTILE_SECRET);
  check.append('response', token);
  if (ip) check.append('remoteip', ip);
  try {
    const v = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: check });
    const out = await v.json();
    if (!out.success) return reply(false, 'The spam check did not pass. Please refresh the page and try again.');
  } catch {
    return reply(false, 'The spam check could not be reached. Please try again in a minute.', 502);
  }

  const clean = {};
  for (const [k, max] of Object.entries(LIMITS)) {
    const v = typeof data[k] === 'string' ? data[k].trim() : '';
    if (v.length > max) return reply(false, `The ${k} field is too long.`);
    clean[k] = v;
  }
  const advisory = clean.kind === 'Advisory or consulting';
  // The short form on the home page only asks for the date out of the event details.
  const eventFields = clean.variant === 'quick' ? ['date_start'] : EVENT;
  const missing = [...ALWAYS, ...(advisory ? [] : eventFields)].filter((k) => !clean[k]);
  delete clean.variant;
  if (missing.length) return reply(false, `Please add ${missing.map((k) => LABELS[k]).join(', ')}.`);
  if (!EMAIL.test(clean.email)) return reply(false, 'That email address does not look right. Please check it and send again.');
  if (clean.message.length < 20) return reply(false, 'Please add a little more in "Anything else": who is in the room and what they should leave with.');
  if (clean.website && !/^https?:\/\//i.test(clean.website)) clean.website = `https://${clean.website}`;
  if (clean.website && !/^https?:\/\/[^\s/]+\.[^\s]+/i.test(clean.website)) return reply(false, 'The event website does not look like a web address.');
  for (const k of ['date_start', 'date_end']) {
    if (clean[k] && !ISO_DATE.test(clean[k])) return reply(false, 'Please pick the date from the calendar.');
  }
  const today = new Date().toISOString().slice(0, 10);
  if (clean.date_start && clean.date_start < today) return reply(false, 'The date is in the past. Please pick an upcoming date.');
  if (clean.date_end && clean.date_end < clean.date_start) return reply(false, 'The end date is before the start date.');
  clean.dates = clean.date_start
    ? fmt(clean.date_start) + (clean.date_end && clean.date_end !== clean.date_start ? ` to ${fmt(clean.date_end)}` : '')
    : '';
  delete clean.date_start;
  delete clean.date_end;

  try {
    const r = await fetch(env.REQUEST_WEBHOOK, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: env.REQUEST_TOKEN, ...clean, ip, userAgent: request.headers.get('user-agent') || '' }),
      redirect: 'follow',
    });
    const out = await r.json().catch(() => ({}));
    if (!out.ok) throw new Error(out.error || `HTTP ${r.status}`);
  } catch (e) {
    console.log('request webhook failed:', e && e.message);
    return reply(false, 'Something went wrong on my side and the request was not sent. Please try again later.', 502);
  }

  return reply(true, "Thanks, your request is in. A confirmation is on its way to your inbox, and I'll reply within a week.");
}

function page(ok, message) {
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${ok ? 'Request sent' : 'Request not sent'} · Techmaharaj</title><link rel="icon" href="/favicon.svg"></head><body style="font:17px/1.6 system-ui,sans-serif;background:#f7f2e9;color:#18150f;max-width:40em;margin:80px auto;padding:0 24px"><h1 style="font-family:Georgia,serif;font-weight:500">${ok ? 'Request sent' : 'Request not sent'}</h1><p>${esc(message)}</p><p><a href="/speaking/">Back to the speaker kit</a></p></body></html>`;
}
