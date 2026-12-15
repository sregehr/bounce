// The Worker in front of the WAVFWD site. Everything is the built app, served as static files,
// except two kinds of path:
// - Listening links: /s/<code> is passed through to the listening page on the Convex server, so a
//   link reads wavfwd.stefanstudio.com/s/... and not the server's own address.
// - Send to Suno: /suno-api/... is passed through to Suno. Suno only lets a browser call it from
//   localhost, so the deployed app talks to Suno through here. Nothing is kept on the way.

// What /suno-api/<path> reaches. The sign-in page itself is not here: the browser goes to it directly.
const SUNO = {
  'oauth/register/': 'https://studio-api-prod.suno.com/api/v2/external/oauth/register/',
  'oauth/token/': 'https://studio-api-prod.suno.com/api/v2/external/oauth/token/',
  mcp: 'https://api.suno.com/mcp',
};
// Where Suno may send a song file: its one-hour upload address is on its own domain or a storage service.
const UPLOAD_HOSTS = /(^|\.)suno\.(com|ai)$|\.amazonaws\.com$|\.r2\.cloudflarestorage\.com$|^storage\.googleapis\.com$|\.blob\.core\.windows\.net$/;
const SUNO_REQUEST_HEADERS = ['content-type', 'accept', 'authorization', 'mcp-protocol-version', 'mcp-session-id', 'last-event-id'];

const pick = (from, names) => {
  const headers = new Headers();
  for (const name of names) {
    const value = from.get(name);
    if (value) headers.set(name, value);
  }
  return headers;
};

async function suno(request, url) {
  // Only this site's own pages may use it: a browser always says where a POST or PUT comes from.
  if (request.headers.get('origin') !== url.origin) return new Response('Not from this site', { status: 403 });
  const path = url.pathname.slice('/suno-api/'.length);
  if (path === 'upload') {
    if (request.method !== 'PUT') return new Response('Method not allowed', { status: 405 });
    let target;
    try {
      target = new URL(url.searchParams.get('to') ?? '');
    } catch {
      return new Response('No upload address', { status: 400 });
    }
    if (target.protocol !== 'https:' || !UPLOAD_HOSTS.test(target.hostname)) return new Response(`Uploads to ${target.hostname} are not passed on`, { status: 400 });
    // The address is signed for the bytes alone, so only their length goes with them.
    return fetch(target, { method: 'PUT', headers: pick(request.headers, ['content-length']), body: request.body });
  }
  const upstream = SUNO[path];
  if (!upstream) return new Response('Not found', { status: 404 });
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const response = await fetch(upstream, { method: 'POST', headers: pick(request.headers, SUNO_REQUEST_HEADERS), body: request.body, redirect: 'manual' });
  // Passed back as it came, event streams included; only Suno's own CORS answer is dropped, as it is for another site.
  const headers = new Headers(response.headers);
  for (const name of [...headers.keys()]) if (name.startsWith('access-control-')) headers.delete(name);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/suno-api/')) return suno(request, url);
    if (!url.pathname.startsWith('/s/')) return env.ASSETS.fetch(request);
    // Only the page and its note form are passed on; anything else under /s/ is not ours to forward.
    if (request.method !== 'GET' && request.method !== 'HEAD' && request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
    const upstream = new URL(url.pathname + url.search, env.LINKS_ORIGIN);
    const headers = pick(request.headers, ['content-type', 'accept', 'accept-language']);
    // The shared listening service also serves the original Bounce site.
    headers.set('X-Listening-App', 'wavfwd');
    // Redirects are handed back as they are: after a note is left the page sends the browser to /s/<code> here.
    return fetch(upstream, { method: request.method, headers, body: request.method === 'POST' ? request.body : undefined, redirect: 'manual' });
  },
};
