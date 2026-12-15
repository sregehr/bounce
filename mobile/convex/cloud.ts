import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { LIMITS, owner, owns } from "./backup";
import { claimed } from "./cleanup";
type Session = {
  id: string;
  name: string;
  lyrics: string;
  beat: { key: string };
  takes: { key: string }[];
  cover: { photoKey?: string; cutoutKey?: string; imageKey?: string };
};

// Bind queued work to the original login even if another account signs in during a request.
const account = { account: v.id("users") };
async function authorize(ctx: QueryCtx, expected: Id<"users">) {
  const user = await getAuthUserId(ctx);
  if (!user || user !== expected) throw new Error("Sign in to the original account.");
  return user;
}

const lookup = (ctx: QueryCtx, userId: Id<"users">, id: string) =>
  ctx.db
    .query("cloudHeads")
    .withIndex("by_owner", (q) => q.eq("userId", userId).eq("projectId", id))
    .unique();

export const list = query({
  args: account,
  handler: async (ctx, args) => {
    const userId = await authorize(ctx, args.account);
    const rows = await ctx.db
      .query("cloudHeads")
      .withIndex("by_owner", (q) => q.eq("userId", userId))
      .collect();
    return rows.map(({ projectId, revision, deleted }) => ({ projectId, revision, deleted }));
  },
});

export const read = query({
  args: { ...account, projectId: v.string() },
  handler: async (ctx, args) => {
    const userId = await authorize(ctx, args.account);
    const head = await lookup(ctx, userId, args.projectId);
    if (!head || head.deleted) return null;
    const body = await ctx.db
      .query("cloudBodies")
      .withIndex("by_head", (q) => q.eq("head", head._id))
      .unique();
    if (!body) throw new Error("Session unavailable.");
    const refs = await ctx.db
      .query("cloudFiles")
      .withIndex("by_head", (q) => q.eq("head", head._id))
      .collect();
    const files = await Promise.all(
      refs.map(async (f) => {
        const file = await ctx.db.system.get(f.storageId);
        if (!file) throw new Error("Session file unavailable.");
        return { key: f.key, size: file.size, sha256: file.sha256, url: await ctx.storage.getUrl(f.storageId) };
      }),
    );
    return { revision: head.revision, data: body.data, files };
  },
});

// Compare and swap in one transaction. The client must pull a racing revision before retrying.
export const publish = mutation({
  args: { ...account, ...owner, projectId: v.string(), base: v.number(), data: v.union(v.string(), v.null()) },
  handler: async (ctx, { account, deviceId, secret, projectId, base, data }) => {
    const userId = await authorize(ctx, account);
    const device = await ctx.db
      .query("devices")
      .withIndex("by_device", (q) => q.eq("deviceId", deviceId))
      .unique();
    if (!device || device.userId !== userId || !(await owns(ctx, deviceId, secret))) return "unlinked" as const;
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(projectId) || projectId in Object.prototype) throw new Error("Invalid project.");
    const current = await lookup(ctx, userId, projectId);
    if ((current?.revision ?? 0) !== base || (!current && data === null)) return "changed" as const;

    // Pin only files already backed up by the authenticated device. Clients never supply storage IDs.
    const files = new Map<string, Id<"_storage">>();
    if (data !== null) {
      const p = JSON.parse(data) as Session;
      if (p.id !== projectId || !p.beat?.key || !Array.isArray(p.takes) || !p.cover || typeof p.lyrics !== "string" || typeof p.name !== "string")
        throw new Error("Invalid session.");
      const keys = new Set([p.beat.key, ...p.takes.map((t) => t.key), p.cover.photoKey, p.cover.cutoutKey, p.cover.imageKey]);
      if (keys.size > LIMITS.files) throw new Error("Too many files.");
      for (const key of keys) {
        if (key == null) continue;
        const f = await ctx.db
          .query("backupFiles")
          .withIndex("by_device_key", (q) => q.eq("deviceId", deviceId).eq("key", key))
          .unique();
        if (!f || !(await ctx.db.system.get(f.storageId))) return "waiting" as const;
        files.set(key, f.storageId);
      }
    }
    if (!current || (current.deleted && data !== null)) {
      const rows = await ctx.db
        .query("cloudHeads")
        .withIndex("by_owner", (q) => q.eq("userId", userId))
        .collect();
      if (rows.filter((r) => !r.deleted).length >= LIMITS.projects) return "full" as const;
    }
    const revision = base + 1;
    const head = current?._id ?? (await ctx.db.insert("cloudHeads", { userId, projectId, revision, deleted: false }));
    if (current) await ctx.db.patch(head, { revision, deleted: data === null });
    const body = await ctx.db
      .query("cloudBodies")
      .withIndex("by_head", (q) => q.eq("head", head))
      .unique();
    if (data !== null) {
      if (body) await ctx.db.patch(body._id, { data });
      else await ctx.db.insert("cloudBodies", { head, data });
    } else if (body) await ctx.db.delete(body._id);

    const refs = await ctx.db
      .query("cloudFiles")
      .withIndex("by_head", (q) => q.eq("head", head))
      .collect();
    for (const ref of refs) {
      if (files.get(ref.key) === ref.storageId) files.delete(ref.key);
      else {
        await ctx.db.delete(ref._id);
        if (!(await claimed(ctx, ref.storageId))) await ctx.storage.delete(ref.storageId);
      }
    }
    for (const [key, storageId] of files) await ctx.db.insert("cloudFiles", { head, key, storageId });
    return revision;
  },
});
