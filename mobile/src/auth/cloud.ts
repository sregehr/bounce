import { useSyncExternalStore } from 'react';
import type { ConvexReactClient } from 'convex/react';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import { backupNow } from '@/data/backup';
import { blobs } from '@/data/db';
import { clearProjectUndo, flushLibrary, getLibrary, hasStorageError, onLibraryChange, update } from '@/data/store';
import { syncOnce, type Result } from '@/data/sync';
import { engineState } from '@/engine/engine';
import { isGuarded } from '@/ui/guard';

type Status = Result | 'storage' | 'offline' | 'working' | 'paused';
let status: Status = 'paused';
const listeners = new Set<() => void>();
function report(next: Status) {
  status = next;
  listeners.forEach((fn) => fn());
}
export const useCloudStatus = () =>
  useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    () => status,
    () => status,
  );

let retry: (() => void) | undefined;
export const syncNow = () => {
  backupNow();
  retry?.();
};

export function setSync(account: string, enabled: boolean) {
  update((l) =>
    l.cloud && l.cloud.account !== account
      ? l
      : {
          ...l,
          cloud: { account, enabled, bases: l.cloud?.bases ?? {} },
        },
  );
  if (enabled) backupNow();
}

function resting() {
  const { take, transport, capture } = engineState();
  return (
    !isGuarded() &&
    !transport.playing &&
    take.mode === 'idle' &&
    capture.status === 'idle' &&
    !document.activeElement?.matches('textarea,input,[contenteditable=true]')
  );
}

// One worker per signed-in library. Watch only revision numbers, then fetch changed songs individually.
export function startCloud(client: ConvexReactClient, account: Id<'users'>) {
  const { deviceId, deviceSecret: secret } = getLibrary().settings;
  const owner = { deviceId, secret };
  let closed = false;
  let running = false;
  let queued = false;
  let linked = false;
  let timer: ReturnType<typeof setTimeout>;
  let projects = getLibrary().projects;
  const index = client.watchQuery(api.cloud.list, { account });
  function active() {
    const l = getLibrary();
    return (
      !closed &&
      !hasStorageError() &&
      l.cloud?.account === account &&
      l.cloud.enabled &&
      l.settings.deviceId === deviceId &&
      l.settings.backup &&
      navigator.onLine !== false &&
      resting()
    );
  }
  function schedule(delay = 900) {
    if (closed) return;
    clearTimeout(timer);
    timer = setTimeout(run, delay);
  }
  async function run() {
    if (closed) return;
    if (running) {
      queued = true;
      return;
    }
    if (!active()) {
      report(hasStorageError() ? 'storage' : navigator.onLine === false ? 'offline' : 'busy');
      schedule(4000);
      return;
    }
    running = true;
    report('working');
    let result: Status = 'error';
    try {
      if (!linked) linked = await client.mutation(api.backup.claim, owner);
      if (!linked) result = 'unlinked';
      else if (active()) {
        const heads = index.localQueryResult() ?? (await client.query(api.cloud.list, { account }));
        result = await syncOnce(
          {
            active,
            library: getLibrary,
            files: blobs,
            read: (projectId) => client.query(api.cloud.read, { account, projectId }),
            publish: (projectId, base, data) => client.mutation(api.cloud.publish, { account, ...owner, projectId, base, data }),
            apply(next, replaced) {
              if (closed) return;
              if (replaced) clearProjectUndo(replaced);
              update(() => next);
            },
          },
          heads,
        );
        await flushLibrary();
      }
    } catch {
      result = 'error';
    } finally {
      running = false;
      if (!closed) {
        report(hasStorageError() ? 'storage' : navigator.onLine === false ? 'offline' : result);
        if (queued || result === 'changed') schedule();
        else if (result === 'busy' || result === 'waiting') schedule(5000);
        else if (result === 'error') schedule(30000);
        queued = false;
      }
    }
  }
  const unsubscribe = index.onUpdate(() => schedule());
  const off = onLibraryChange((l) => {
    if (l.projects === projects) return;
    projects = l.projects;
    schedule();
  });
  retry = () => schedule(0);
  const offline = () => report('offline');
  window.addEventListener('online', syncNow);
  window.addEventListener('offline', offline);
  schedule(0);
  return () => {
    closed = true;
    clearTimeout(timer);
    off();
    unsubscribe();
    window.removeEventListener('online', syncNow);
    window.removeEventListener('offline', offline);
    retry = undefined;
    report('paused');
  };
}
