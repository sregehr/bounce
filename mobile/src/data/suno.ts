// Send to Suno (spike): puts a finished song into the user's Suno library, where they can cover,
// extend or remix it. Bounce signs in to Suno with OAuth (PKCE, registering itself the first
// time) and talks to Suno's MCP server over plain HTTP. The audio itself skips the MCP request:
// Suno hands back a one-hour upload address and the browser sends the file straight there.
//
// Web only for now: the sign-in leaves the page and comes back to /suno, and tokens are kept in
// this site's storage. Suno only lets a browser call it from localhost, so the deployed site goes
// through its own Worker (/suno-api/..., see worker.js), which passes each request on unchanged.
import { Platform } from 'react-native';

import { encodeWav } from '@/dsp/wav';

import { LOUDNESS } from './exporting';
import type { Project } from './model';
import { getMix } from './studio';

const RESOURCE = 'https://api.suno.com';
const AUTH = 'https://studio-api-prod.suno.com/api/v2/external/oauth';
// Calls straight to Suno from localhost, where it allows them; anywhere else through this site's Worker.
const direct = () => ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
const MCP = () => (direct() ? 'https://api.suno.com/mcp' : '/suno-api/mcp');
const AUTH_CALLS = () => (direct() ? AUTH : '/suno-api/oauth');
const uploadAddress = (url: string) => (direct() ? url : `/suno-api/upload?to=${encodeURIComponent(url)}`);
// What Suno's MCP server checks for: it reads the profile on every call, the upload writes to the
// library, and completing an upload spends the user's Suno credits.
const SCOPES = 'api:v0 profile:read library:read library:write credits:spend offline_access';
const PROTOCOL = '2025-06-18';

const KEEP = 'bounce.suno';
const PENDING = 'bounce.suno.pending';
export const RETURN_PATH = '/suno';

export const sunoAvailable = Platform.OS === 'web' && typeof window !== 'undefined' && typeof localStorage !== 'undefined';

type Tokens = { access: string; refresh?: string; expires: number; scopes?: string };
type Kept = { clientId?: string; redirect?: string; scopes?: string; tokens?: Tokens };

const read = (): Kept => {
  try {
    return JSON.parse(localStorage.getItem(KEEP) ?? '{}') as Kept;
  } catch {
    return {};
  }
};
const write = (k: Kept) => localStorage.setItem(KEEP, JSON.stringify(k));
// The MCP session: whether it has been opened, and the id the server handed out if it did. Both
// belong to one sign-in, so they are forgotten with it.
let opened: Promise<unknown> | null = null;
let session: string | null = null;
// Tokens from a sign-in that asked for less than Bounce now needs are no use: sign in again.
const usable = (t?: Tokens) => (t && t.scopes === SCOPES ? t : undefined);

export const sunoSignedIn = () => sunoAvailable && !!usable(read().tokens);
/** Forgets the user's Suno sign-in on this device. Also run when they sign out of Bounce. */
export const signOutOfSuno = () => {
  if (!sunoAvailable) return;
  const { clientId, redirect, scopes } = read();
  write({ clientId, redirect, scopes });
  opened = null;
  session = null;
};

/** Thrown when Suno needs the user to sign in (again) before anything can be sent. */
export class SunoSignIn extends Error {
  constructor() {
    super('Sign in to Suno to send songs there.');
  }
}

const redirectUri = () => `${window.location.origin}${RETURN_PATH}`;

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));
const challenge = async (verifier: string) => b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));

// On the live site Bounce's client id is the address of a document it publishes
// (public/suno-client.json), so Suno's consent screen shows one Bounce with its name, icon and
// privacy page. Keep that document's scope and redirect in step with SCOPES and RETURN_PATH.
const SITE = 'https://bounce.stefanstudio.com';
const CLIENT_DOCUMENT = `${SITE}/suno-client.json`;

/** Bounce's client id with Suno: the published document on the live site; anywhere else (Suno
 * cannot read a document there) registered once per site address. */
async function clientId(): Promise<string> {
  if (window.location.origin === SITE) return CLIENT_DOCUMENT;
  const kept = read();
  const redirect = redirectUri();
  if (kept.clientId && kept.redirect === redirect && kept.scopes === SCOPES) return kept.clientId;
  const response = await fetch(`${AUTH_CALLS()}/register/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_name: 'Bounce', redirect_uris: [redirect], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none', scope: SCOPES }),
  });
  if (!response.ok) throw new Error(`Suno would not register Bounce (${response.status}): ${(await response.text()).slice(0, 200)}`);
  const { client_id } = (await response.json()) as { client_id: string };
  write({ ...kept, clientId: client_id, redirect, scopes: SCOPES });
  return client_id;
}

/** Leaves for Suno's sign-in page. It comes back to /suno, which finishes and returns to `back`. */
export async function startSunoSignIn(back: string) {
  const id = await clientId();
  const verifier = random(48);
  const state = random(16);
  sessionStorage.setItem(PENDING, JSON.stringify({ verifier, state, back }));
  const params = new URLSearchParams({ response_type: 'code', client_id: id, redirect_uri: redirectUri(), scope: SCOPES, state, code_challenge: await challenge(verifier), code_challenge_method: 'S256', resource: RESOURCE });
  window.location.assign(`${AUTH}/authorize/?${params}`);
}

async function token(body: Record<string, string>): Promise<Tokens> {
  const response = await fetch(`${AUTH_CALLS()}/token/`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ...body, client_id: await clientId(), resource: RESOURCE }) });
  if (!response.ok) throw new Error(`Suno sign-in failed (${response.status}): ${(await response.text()).slice(0, 200)}`);
  const t = (await response.json()) as { access_token: string; refresh_token?: string; expires_in?: number };
  const tokens = { access: t.access_token, refresh: t.refresh_token, expires: Date.now() + (t.expires_in ?? 3600) * 1000, scopes: SCOPES };
  write({ ...read(), tokens });
  return tokens;
}

/** Finishes a sign-in on /suno. Returns where to go back to. */
export async function finishSunoSignIn(code: string, state: string): Promise<string> {
  const pending = JSON.parse(sessionStorage.getItem(PENDING) ?? 'null') as { verifier: string; state: string; back: string } | null;
  sessionStorage.removeItem(PENDING);
  if (!pending || pending.state !== state) throw new Error('That Suno sign-in did not start here. Try again from Share.');
  await token({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(), code_verifier: pending.verifier });
  return pending.back;
}

async function access(force = false): Promise<string> {
  const tokens = usable(read().tokens);
  if (!tokens) throw new SunoSignIn();
  if (!force && tokens.expires > Date.now() + 60_000) return tokens.access;
  if (!tokens.refresh) return (signOutOfSuno(), Promise.reject(new SunoSignIn()));
  try {
    return (await token({ grant_type: 'refresh_token', refresh_token: tokens.refresh })).access;
  } catch {
    signOutOfSuno();
    throw new SunoSignIn();
  }
}

// One JSON-RPC exchange with the MCP server. It may answer as JSON or as a short event stream.
let nextId = 1;
async function rpc(method: string, params: unknown, retried = false): Promise<unknown> {
  const id = method.startsWith('notifications/') ? undefined : nextId++;
  const headers: Record<string, string> = { Authorization: `Bearer ${await access(retried)}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': PROTOCOL };
  if (session) headers['Mcp-Session-Id'] = session;
  const response = await fetch(MCP(), { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', method, params, ...(id === undefined ? {} : { id }) }) });
  if (response.status === 401 && !retried) return rpc(method, params, true);
  if (response.status === 401) throw (signOutOfSuno(), new SunoSignIn());
  if (!response.ok && response.status !== 202) throw new Error(`Suno answered ${response.status}: ${(await response.text()).slice(0, 200)}`);
  session = response.headers.get('Mcp-Session-Id') ?? session;
  if (id === undefined) return null;
  const text = await response.text();
  const messages = (response.headers.get('Content-Type') ?? '').includes('event-stream')
    ? text.split('\n').filter((l) => l.startsWith('data:')).map((l) => JSON.parse(l.slice(5)) as { id?: number; result?: unknown; error?: { message: string } })
    : [JSON.parse(text) as { id?: number; result?: unknown; error?: { message: string } }];
  const answer = messages.find((m) => m.id === id);
  if (!answer) throw new Error('Suno did not answer.');
  if (answer.error) throw new Error(`Suno: ${answer.error.message}`);
  return answer.result;
}

const connect = () =>
  (opened ??= rpc('initialize', { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'Bounce', version: '1.0' } })
    .then(() => rpc('notifications/initialized', {}))
    .catch((e) => ((opened = null), Promise.reject(e))));

type ToolResult = { isError?: boolean; structuredContent?: unknown; content?: { type: string; text?: string }[] };
async function tool<T>(name: string, args: Record<string, unknown>): Promise<T> {
  await connect();
  const result = (await rpc('tools/call', { name, arguments: args })) as ToolResult;
  const text = result.content?.find((c) => c.type === 'text')?.text ?? '';
  if (result.isError) throw new Error(`Suno: ${text || 'that did not work'}`);
  if (result.structuredContent) return result.structuredContent as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Suno answered in a way Bounce did not expect: ${text.slice(0, 200)}`);
  }
}

type Clip = { id: string; status: string; error?: string | null };
type Usage = { suno_account?: { credits_remaining?: number } };

/** The user's Suno credits left, or null when Suno would not say. */
export async function sunoCredits(): Promise<number | null> {
  try {
    const left = (await tool<Usage>('account-usage', {})).suno_account?.credits_remaining;
    return typeof left === 'number' ? left : null;
  } catch (e) {
    if (e instanceof SunoSignIn) throw e;
    return null;
  }
}

export type SunoSent = { id: string; ready: boolean; used: number | null; left: number | null };

/** How long to wait for Suno to finish with an upload before saying it is still working on it. */
const PATIENCE = 120_000;

/**
 * Renders the song loud, as for posting, and puts it in the user's Suno library. Suno then works
 * on it: it checks the audio, including for copyright, and transcribes the lyrics from the vocals.
 * Waits for that, and throws Suno's reason if it turns the song down. `ready` is false when Suno
 * was still working on it after two minutes. Suno does not say what an upload costs, so the
 * credits are read before and after: `used` is the difference, or null if either read failed.
 */
export async function sendToSuno(project: Project, onStage?: (stage: string) => void): Promise<SunoSent> {
  await access();
  const before = await sunoCredits();
  onStage?.('Rendering the song');
  const mix = await getMix(project, { targetLufs: LOUDNESS.loud });
  // No type on the file: the upload address is signed for the bytes alone, as `curl -T` sends them.
  const file = new Blob([encodeWav(mix.channels, mix.sampleRate, 16)]);
  onStage?.('Asking Suno for a place');
  const started = await tool<{ id: string; upload_url: string }>('audio-upload-create', { title: project.name.slice(0, 256) });
  onStage?.('Uploading');
  const put = await fetch(uploadAddress(started.upload_url), { method: 'PUT', body: file });
  if (!put.ok) throw new Error(`The upload to Suno failed (${put.status}): ${(await put.text()).slice(0, 200)}`);
  onStage?.('Handing it to Suno');
  await tool('audio-upload-complete', { id: started.id });
  onStage?.('Suno is checking it');
  let ready = false;
  for (const until = Date.now() + PATIENCE; Date.now() < until && !ready; ) {
    await new Promise((done) => setTimeout(done, 3000));
    const clip = await tool<Clip>('audio-retrieve', { id: started.id });
    if (clip.status === 'error') throw new Error(clip.error ? `Suno turned it down: ${clip.error}.` : 'Suno could not take this song.');
    ready = clip.status === 'complete';
  }
  const left = await sunoCredits();
  return { id: started.id, ready, used: before !== null && left !== null ? before - left : null, left };
}
