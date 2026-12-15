import { newId, type Library, type Project, type Snapshot } from './model';

export const KEEP_DAYS = 30;
export const VERSIONS = 12;
const lifetime = KEEP_DAYS * 86400000;
const interval = 5 * 60000;

export const projectKeys = (p: Project) => [
  ...new Set([p.beat.key, ...p.takes.map((t) => t.key), p.cover.photoKey, p.cover.cutoutKey, p.cover.imageKey].filter((k): k is string => !!k)),
];

// Immutable projects share the original files. Only the metadata is copied to history.
export function checkpoint(lib: Library, project: Project, kind: Snapshot['kind'], now = Date.now()): Library {
  const entry = { id: newId(), project, at: now, kind };
  let versions = kind === 'deleted' ? 0 : 1;
  const keep = (lib.recovery ?? []).filter((s) => {
    if (s.project.id !== project.id) return true;
    if (s.kind === 'deleted') return kind !== 'deleted';
    return ++versions <= VERSIONS;
  });
  return { ...lib, recovery: [entry, ...keep] };
}

export function expire(lib: Library, now = Date.now()) {
  if (!lib.recovery?.some((s) => now - s.at >= lifetime)) return lib;
  return { ...lib, recovery: lib.recovery.filter((s) => now - s.at < lifetime) };
}

// One snapshot per stretch of editing. Always protect the old files before replacing audio or art.
export function protectEdits(before: Library, after: Library, now = Date.now()): Library {
  if (before.projects === after.projects || before.settings.deviceId !== after.settings.deviceId) return after;
  const old = new Map(before.projects.map((p) => [p.id, p]));
  let next = expire(after, now);
  for (const p of after.projects) {
    const prior = old.get(p.id);
    if (!prior || prior === p) continue;
    const keys = new Set(projectKeys(p));
    const filesChanged = projectKeys(prior).some((k) => !keys.has(k));
    const latest = next.recovery?.find((s) => s.project.id === p.id);
    if (latest?.project === prior) continue;
    if (!filesChanged && latest && now - latest.at < interval) continue;
    // Renders can refresh measurements on playback without changing the performance.
    if (
      !filesChanged &&
      prior.updatedAt === p.updatedAt &&
      prior.takes.length === p.takes.length &&
      Object.keys({ ...p, ...prior }).every((k) => ['stats', 'statsOf', 'takes'].includes(k) || p[k as keyof Project] === prior[k as keyof Project])
    )
      continue;
    next = checkpoint(next, prior, 'auto', now);
  }
  return next;
}

export function withoutProject(lib: Library, id: string): Library {
  return {
    ...lib,
    projects: lib.projects.filter((p) => p.id !== id),
    currentId: lib.currentId === id ? null : lib.currentId,
    beatId: lib.beatId === id ? null : lib.beatId,
    songId: lib.songId === id ? null : lib.songId,
  };
}
