import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { emptyLibrary, type Library, type Project } from '../src/data/model';
import { checkpoint, expire, KEEP_DAYS, projectKeys, protectEdits, VERSIONS, withoutProject } from '../src/data/recovery';
import { syncOnce, type SyncPort } from '../src/data/sync';
import { blobs } from '../src/data/db';
import { createProject, getLibrary, removeProject, recoverSnapshot, restoreProject, saveVersion, setLyrics } from '../src/data/store';

const beat = {
  key: 'beat',
  durationSec: 180,
  sampleRate: 48000,
  channels: 2,
  source: 'import' as const,
  sourceLabel: 'beat',
  peakDb: -1,
  lufs: -12,
  clipped: false,
  trimmedSec: 0,
  wave: [],
  leadSec: 0,
  bpm: 92,
  musicalKey: null,
};
const digest = (data: string) => createHash('sha256').update(data).digest('base64');
const revisions = new Map<string, { revision: number; data: string | null }>();
function device(projects: Project[]) {
  let lib: Library = { ...emptyLibrary(), cloud: { account: 'artist', enabled: true, bases: {} }, projects };
  const files = new Map<string, Blob>();
  const port: SyncPort = {
    active: () => true,
    library: () => lib,
    apply: (next) => {
      lib = protectEdits(lib, next);
    },
    files: {
      get: async (key) => files.get(key),
      put: async (key, blob) => {
        files.set(key, blob);
      },
    },
    async read(id) {
      const row = revisions.get(id);
      if (!row?.data) return null;
      return {
        revision: row.revision,
        data: row.data,
        files: projectKeys(JSON.parse(row.data)).map((key) => ({
          key,
          size: key.length,
          sha256: digest(key),
          url: 'data:audio/wav,' + key,
        })),
      };
    },
    async publish(id, base, data) {
      if ((revisions.get(id)?.revision ?? 0) !== base) return 'changed';
      revisions.set(id, { revision: base + 1, data });
      return base + 1;
    },
  };
  return {
    port,
    files,
    get: () => lib,
    sync: () =>
      syncOnce(
        port,
        [...revisions].map(([projectId, { revision, data }]) => ({ projectId, revision, deleted: data === null })),
      ),
    edit: (id: string, lyrics: string) => port.apply({ ...lib, projects: lib.projects.map((p) => (p.id === id ? { ...p, lyrics } : p)) }),
    remove: (id: string) =>
      port.apply(
        checkpoint(
          withoutProject(lib, id),
          lib.projects.find((p) => p.id === id)!,
          'deleted',
        ),
      ),
  };
}

async function main() {
  await blobs.put(beat.key, new Blob(['beat']));
  const p = createProject(beat, 'Night bus');
  const id = p.id;
  saveVersion(id);
  const saved = getLibrary().recovery![0];
  setLyrics(id, 'first verse');
  const copy = await recoverSnapshot(saved.id);
  assert.notEqual(copy.id, id);
  assert.equal(copy.lyrics, '');
  assert.equal(getLibrary().projects.find((song) => song.id === id)?.lyrics, 'first verse');
  removeProject(id);
  restoreProject();
  assert(!getLibrary().recovery?.some((s) => s.kind === 'deleted'));
  removeProject(id);
  const deleted = getLibrary().recovery![0];
  await blobs.delete(beat.key);
  await assert.rejects(recoverSnapshot(deleted.id));
  await blobs.put(beat.key, new Blob(['beat']));
  assert.equal((await recoverSnapshot(deleted.id)).id, id);
  let current = emptyLibrary();
  for (let i = 0; i < 20; i++) current = checkpoint(current, p, 'saved', i);
  assert.equal(current.recovery!.length, VERSIONS);
  assert.equal(expire(current, KEEP_DAYS * 86400000 + 20).recovery!.length, 0);
  console.log('ok   Version copies, undo, missing audio protection, undelete and retention');

  const song = {
    ...p,
    id: 'release',
    saved: { from: id, at: 1 },
    takeId: 'voice',
    takes: [{ ...beat, key: 'take', id: 'voice', voice: null, number: 1, createdAt: 1, phaseSec: 0, loop: p.loop, origin: 'recorded' as const }],
    cover: { ...p.cover, imageKey: 'cover' },
  };
  const a = device([p, song]);
  const b = device([]);
  assert.equal(await a.sync(), 'synced');
  assert.equal(await b.sync(), 'synced');
  assert.deepEqual(
    b.get().projects.find((x) => x.saved),
    song,
  );
  assert.deepEqual([...b.files.keys()].sort(), ['beat', 'cover', 'take']);
  a.edit(id, 'from my phone');
  b.edit(id, 'from my computer');
  await a.sync();
  assert.equal(await b.sync(), 'changed');
  const conflict = b.get().projects.find((x) => x.name.includes('conflict copy'))!;
  assert.equal(conflict.lyrics, 'from my computer');
  assert.equal(b.get().projects.find((x) => x.id === id)?.lyrics, 'from my phone');
  await b.sync();
  await a.sync();
  assert.deepEqual(
    a.get().projects.find((x) => x.id === conflict.id),
    conflict,
  );
  assert.equal(revisions.get(id)?.revision, 2);
  console.log('ok   Two devices converge with lyrics, takes, mixes, cover, release and both offline edits');

  a.remove(id);
  b.edit(id, 'still writing');
  await a.sync();
  await b.sync();
  assert(b.get().projects.some((x) => x.lyrics === 'still writing'));
  assert(!b.get().projects.some((x) => x.id === id));
  assert(b.get().recovery?.some((x) => x.kind === 'deleted' && x.project.id === id));
  await b.sync();
  await a.sync();
  assert.equal(a.get().projects.filter((x) => x.lyrics === 'still writing').length, 1);
  a.remove('release');
  b.edit('release', 'new release');
  await b.sync();
  await a.sync();
  assert(a.get().projects.some((x) => x.lyrics === 'new release'));
  assert(!a.get().recovery?.some((x) => x.kind === 'deleted' && x.project.id === 'release'));
  assert(a.get().recovery?.some((x) => x.kind === 'remote' && x.project.id === 'release' && x.project.lyrics === song.lyrics));
  console.log('ok   Deletion versus offline work preserves the latest edit in either order');

  const formerVersions = a.get().recovery?.length;
  a.remove('release');
  await a.sync();
  await b.sync();
  const deletedRelease = b.get().recovery!.find((x) => x.kind === 'deleted' && x.project.id === 'release')!;
  b.port.apply({ ...b.get(), projects: [deletedRelease.project, ...b.get().projects], recovery: b.get().recovery!.filter((x) => x !== deletedRelease) });
  await b.sync();
  await a.sync();
  assert.equal(a.get().projects.filter((x) => x.id === 'release').length, 1);
  assert(!a.get().recovery?.some((x) => x.kind === 'deleted' && x.project.id === 'release'));
  assert.equal(a.get().recovery?.length, formerVersions);
  console.log('ok   A restore on a second device clears Recently deleted without duplicating version history');

  const c = device([]);
  c.files.set('beat', new Blob(['oops']));
  assert.equal(await c.sync(), 'error');
  assert.equal(c.get().projects.length, 0);
  assert.equal(await c.files.get('beat')!.text(), 'oops');
  c.files.clear();
  c.port.active = () => false;
  assert.equal(await c.sync(), 'busy');
  c.port.active = () => true;
  assert.equal(await c.sync(), 'synced');
  assert.equal(c.get().projects.length, a.get().projects.length);
  b.edit(conflict.id, 'remote');
  await b.sync();
  const read = c.port.read;
  c.port.read = async (key) => {
    c.edit(key, 'local');
    return read(key);
  };
  assert.equal(await c.sync(), 'changed');
  assert.equal(c.get().projects.find((x) => x.id === conflict.id)?.lyrics, 'local');
  c.port.read = read;
  await c.sync();
  assert(c.get().projects.some((x) => x.lyrics === 'local'));
  assert(c.get().projects.some((x) => x.lyrics === 'remote'));
  console.log('ok   Damaged files, interrupted sync and edits during download cannot replace local work');
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
