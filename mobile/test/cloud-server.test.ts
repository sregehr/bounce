import assert from 'node:assert/strict';
import { convexTest } from 'convex-test';
import { defineSchema, queryGeneric } from 'convex/server';
import { v } from 'convex/values';
import { api } from '../convex/_generated/api';
import schema from '../convex/schema';

async function main() {
  const modules = { './_generated/server.js': () => import('../convex/_generated/server') };
  const t = convexTest(schema, {
    ...modules,
    './cloud.ts': () => import('../convex/cloud'),
    './backup.ts': () => import('../convex/backup'),
  });
  // Stand in only for the login provider. Each fixture session belongs to the user of the same id.
  t.registerComponent('auth', defineSchema({}), {
    ...modules,
    './public.ts': async () => ({
      getSession: queryGeneric({ args: { sessionId: v.string() }, handler: (_, { sessionId }) => ({ userId: sessionId }) }),
    }),
  });
  const account = await t.run((ctx) => ctx.db.insert('users', { name: 'A' }));
  const other = await t.run((ctx) => ctx.db.insert('users', { name: 'B' }));
  const a = t.withIdentity({ subject: account });
  const b = t.withIdentity({ subject: other });
  const owner = { deviceId: 'fixture-device-1234', secret: 'test'.repeat(10) };
  const projectId = 'night';
  const key = 'beat';
  const data = JSON.stringify({ id: projectId, name: 'Night', lyrics: '', beat: { key }, takes: [], cover: {} });
  const publish = { account, ...owner, projectId, base: 0, data };
  const read = { account, projectId };
  await assert.rejects(t.query(api.cloud.list, { account }));
  assert.equal(await a.mutation(api.backup.claim, owner), true);
  assert.equal(await b.mutation(api.backup.claim, owner), false);
  assert.equal(await a.mutation(api.cloud.publish, publish), 'waiting');
  const storageId = await t.run((ctx) => ctx.storage.store(new Blob(['music'])));
  await t.mutation(api.backup.saveFile, { ...owner, key, storageId, size: 5 });
  assert.equal(await a.mutation(api.cloud.publish, publish), 1);
  assert.equal(await a.mutation(api.cloud.publish, publish), 'changed');
  assert.equal(await a.mutation(api.cloud.publish, { ...publish, base: 1, secret: 'wrong' }), 'unlinked');
  await assert.rejects(b.mutation(api.cloud.publish, publish));
  await assert.rejects(b.query(api.cloud.read, read));
  assert.deepEqual(await b.query(api.cloud.list, { account: other }), []);
  assert.equal(await b.mutation(api.cloud.publish, { ...publish, account: other }), 'unlinked');
  console.log('ok   Private account reads, device binding and stale writes');
  await t.mutation(api.backup.removeProject, { ...owner, localId: projectId, fileKeys: [key] });
  const pinned = await a.query(api.cloud.read, read);
  assert.equal(pinned?.files[0].size, 5);
  assert.equal(pinned?.data, data);
  assert.equal(await a.mutation(api.cloud.publish, { ...publish, base: 1, data: null }), 2);
  assert.equal(await a.query(api.cloud.read, read), null);
  assert.deepEqual(await a.query(api.cloud.list, { account }), [{ projectId, revision: 2, deleted: true }]);
  assert.equal(await t.run((ctx) => ctx.db.system.get(storageId)), null);
  console.log('ok   Synced audio survives device backup deletion until the last reference is gone');
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
