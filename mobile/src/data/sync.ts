import { newId, type CloudBase, type Library, type Project } from './model';
import { checkpoint, projectKeys, withoutProject } from './recovery';

export type Head = { projectId: string; revision: number; deleted: boolean };
type FileRef = { key: string; size: number; sha256: string; url: string | null };
type Reply = 'changed' | 'waiting' | 'unlinked' | 'full';
export type Result = Reply | 'synced' | 'busy' | 'error';
export interface SyncPort {
  library(): Library;
  active(): boolean;
  apply(next: Library, replaced?: string): void;
  read(id: string): Promise<{ revision: number; data: string; files: FileRef[] } | null>;
  publish(id: string, base: number, data: string | null): Promise<number | Reply>;
  files: { get(key: string): Promise<Blob | undefined>; put(key: string, blob: Blob): Promise<void> };
}

// Analysis refreshed during playback must not turn an offline listen into an edit.
const signatures = new WeakMap<Project, string>();
function signature(project?: Project) {
  if (!project) return null;
  let value = signatures.get(project);
  if (!value) {
    value = JSON.stringify({ ...project, stats: null, statsOf: undefined, takes: project.takes.map((t) => ({ ...t, voice: null })) });
    signatures.set(project, value);
  }
  return value;
}

async function download(port: SyncPort, project: Project, files: FileRef[]) {
  const refs = new Map(files.map((f) => [f.key, f]));
  for (const key of projectKeys(project)) {
    if (!port.active()) return false;
    const file = refs.get(key);
    if (!file) throw new Error('Missing file reference.');
    const here = await port.files.get(key);
    let blob = here;
    if (!blob) {
      if (!file.url) throw new Error('Missing file.');
      const response = await fetch(file.url);
      if (!response.ok) throw new Error('Download failed.');
      blob = await response.blob();
    }
    if (blob.size !== file.size) throw new Error('Incomplete file.');
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
    const digest = btoa(String.fromCharCode(...hash));
    if (digest !== file.sha256 && Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('') !== file.sha256) {
      throw new Error('File contents differ.');
    }
    if (!port.active()) return false;
    if (!here) await port.files.put(key, blob);
  }
  return true;
}

function remember(lib: Library, id: string, base: CloudBase): Library {
  const cloud = lib.cloud!;
  return { ...lib, cloud: { ...cloud, bases: { ...cloud.bases, [id]: base } } };
}

async function reconcile(port: SyncPort, id: string, head?: Head): Promise<Result> {
  const lib = port.library();
  const base = lib.cloud!.bases[id];
  const local = lib.projects.find((p) => p.id === id);
  const data = signature(local);
  const pending = data !== (base?.data ?? null);
  const revision = head?.revision ?? 0;
  if ((base?.revision ?? 0) > revision) return 'changed';
  if (!head || base?.revision === revision) {
    if (!pending) return 'synced';
    // A missing local project can only delete a revision we previously observed.
    const ack = await port.publish(id, revision, local ? JSON.stringify(local) : null);
    if (typeof ack !== 'number') return ack;
    const current = port.library();
    if (current.cloud?.account !== lib.cloud?.account || current.settings.deviceId !== lib.settings.deviceId || current.cloud?.bases[id] !== base)
      return 'changed';
    // Acknowledge precisely what was sent, even when typing resumed during upload.
    port.apply(remember(current, id, { revision: ack, data }));
    return signature(current.projects.find((p) => p.id === id)) === data ? 'synced' : 'changed';
  }

  let remote: Project | undefined;
  if (!head.deleted) {
    const body = await port.read(id);
    if (!body || body.revision !== revision) return 'changed';
    remote = JSON.parse(body.data) as Project;
    if (remote.id !== id || !remote.beat?.key || !Array.isArray(remote.takes) || !remote.cover) return 'error';
    if (!(await download(port, remote, body.files))) return 'busy';
  }
  if (!port.active()) return 'busy';
  const current = port.library();
  if (current.projects.find((p) => p.id === id) !== local || current.cloud?.bases[id] !== base) return 'changed';
  const incoming = signature(remote);
  let next = remember(current, id, { revision, data: incoming });
  if (data === incoming) {
    port.apply(next);
    return 'synced';
  }

  // When both sides moved, keep the offline performance as its own playable project.
  const copy = pending && local ? { ...local, id: newId(), name: local.name + ' (conflict copy)' } : undefined;
  if (local) next = checkpoint(next, local, remote ? 'remote' : 'deleted');
  // A restore on another device makes this ID live again. Keep a different
  // local arrangement in version history without offering a second undelete.
  if (remote && !local) {
    const deleted = next.recovery?.find((s) => s.kind === 'deleted' && s.project.id === id);
    if (deleted) {
      next = { ...next, recovery: next.recovery?.filter((s) => s !== deleted) };
      if (signature(deleted.project) !== incoming) next = checkpoint(next, deleted.project, 'remote', deleted.at);
    }
  }
  if (remote) next = { ...next, projects: local ? next.projects.map((p) => (p.id === id ? remote! : p)) : [remote, ...next.projects] };
  else next = withoutProject(next, id);
  if (copy)
    next = {
      ...next,
      projects: [copy, ...next.projects],
      currentId: current.currentId === id ? copy.id : next.currentId,
      beatId: current.beatId === id ? copy.id : next.beatId,
      songId: current.songId === id ? copy.id : next.songId,
    };
  port.apply(next, id);
  return copy ? 'changed' : 'synced';
}

export async function syncOnce(port: SyncPort, heads: Head[]): Promise<Result> {
  const remote = new Map(heads.map((h) => [h.projectId, h]));
  const ids = new Set([...port.library().projects.map((p) => p.id), ...remote.keys()]);
  let result: Result = 'synced';
  for (const id of ids) {
    if (!port.active()) return 'busy';
    try {
      const status = await reconcile(port, id, remote.get(id));
      if (status === 'unlinked' || status === 'busy') return status;
      if (status !== 'synced' && result !== 'error' && result !== 'full') result = status;
    } catch {
      // An unavailable take should not block other songs.
      result = 'error';
    }
  }
  return result;
}
