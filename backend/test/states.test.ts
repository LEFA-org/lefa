import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { addImage, approveRights, draftBuildRelease, makeApp, newCreation, publish, seedCatalog, signup, sql, type Client } from './helpers.js';

// FND-06: FK / unique / state transition rules.
let app: FastifyInstance;
let owner: Client, mod: Client;
beforeAll(async () => {
  app = await makeApp();
  owner = await signup(app, ['creator']);
  mod = await signup(app, ['moderator']);
  await seedCatalog();
});
afterAll(async () => { await app.close(); });

describe('creation lifecycle', () => {
  it('owner publishes/unpublishes; holds and removals are staff-only', async () => {
    const c = await newCreation(owner);
    await addImage(owner, c.id);
    expect((await owner.req('PATCH', `/api/v1/creations/${c.id}`, { lifecycleStatus: 'active' })).json().lifecycleStatus).toBe('active');
    expect((await owner.req('PATCH', `/api/v1/creations/${c.id}`, { lifecycleStatus: 'removed' })).statusCode).toBe(403);
    expect((await owner.req('PATCH', `/api/v1/creations/${c.id}`, { lifecycleStatus: 'restricted' })).statusCode).toBe(403);
    expect((await mod.req('PATCH', `/api/v1/creations/${c.id}`, { lifecycleStatus: 'restricted' })).statusCode).toBe(200);
    // Owner cannot edit or lift a hold.
    expect((await owner.req('PATCH', `/api/v1/creations/${c.id}`, { title: 'dodge' })).statusCode).toBe(403);
    expect((await owner.req('PATCH', `/api/v1/creations/${c.id}`, { lifecycleStatus: 'active' })).statusCode).toBe(403);
  });

  it('rejects transitions that do not exist', async () => {
    const c = await newCreation(owner);
    expect((await mod.req('PATCH', `/api/v1/creations/${c.id}`, { lifecycleStatus: 'restricted' })).statusCode).toBe(409);
  });

  it('enforces unique slugs', async () => {
    const res1 = await owner.req('POST', '/api/v1/creations', { title: 'a', slug: 'unique-slug-test' });
    const res2 = await owner.req('POST', '/api/v1/creations', { title: 'b', slug: 'unique-slug-test' });
    expect([res1.statusCode, res2.statusCode]).toEqual([201, 409]);
  });
});

describe('release lifecycle + immutability', () => {
  it('forbids duplicate (creation_id, version)', async () => {
    const c = await newCreation(owner);
    expect((await owner.req('POST', `/api/v1/creations/${c.id}/releases`, { version: '1.0' })).statusCode).toBe(201);
    const dup = await owner.req('POST', `/api/v1/creations/${c.id}/releases`, { version: '1.0' });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error.code).toBe('duplicate');
  });

  it('draft → in_review (owner) → published (moderator only) → frozen content', async () => {
    const c = await newCreation(owner);
    await publish(owner, c.id);
    await approveRights(owner, mod, c.id, { instructions_distribution: true, photo_display: true, model_publish: false, paid_sale: false, physical_kit: false });
    const id = await draftBuildRelease(owner, c.id);
    expect((await owner.req('PATCH', `/api/v1/releases/${id}`, { status: 'paused' })).statusCode).toBe(409);
    expect((await owner.req('POST', `/api/v1/releases/${id}/submit-review`, {})).statusCode).toBe(200);
    expect((await owner.req('PATCH', `/api/v1/releases/${id}`, { changelog: 'edited' })).statusCode).toBe(403);
    expect((await owner.req('PATCH', `/api/v1/releases/${id}`, { status: 'published' })).statusCode).toBe(403);
    const pub = await mod.req('PATCH', `/api/v1/admin/reviews/releases/${id}`, { status: 'published', note: 'ok' });
    expect(pub.statusCode).toBe(200);
    expect(pub.json().publishedAt).toBeTruthy();
    // Published content can never be edited, even by staff: a new version is required.
    expect((await mod.req('PATCH', `/api/v1/releases/${id}`, { manifest: { x: 1 } })).statusCode).toBe(403);
    expect((await owner.req('DELETE', `/api/v1/releases/${id}`)).statusCode).toBe(403);
    expect((await owner.req('PATCH', `/api/v1/releases/${id}`, { status: 'paused' })).statusCode).toBe(200);
    expect((await owner.req('PATCH', `/api/v1/releases/${id}`, { status: 'published' })).statusCode).toBe(403);
  });

  it('cascading FK: releases belong to an existing creation', async () => {
    await expect(sql.query("INSERT INTO creation_releases (creation_id, version) VALUES (gen_random_uuid(), '1.0')")).rejects.toThrow(/foreign key/);
  });
});

describe('audit log', () => {
  it('records state changes and is append-only even for the owner connection', async () => {
    const c = await newCreation(owner);
    await addImage(owner, c.id);
    await owner.req('PATCH', `/api/v1/creations/${c.id}`, { lifecycleStatus: 'active' });
    const { rows } = await sql.query("SELECT action, metadata FROM audit_events WHERE object_id = $1 ORDER BY id", [c.id]);
    expect(rows.map((r) => r.action)).toEqual(['creation.created', 'media.added', 'creation.updated']);
    expect(rows[2].metadata.lifecycle).toEqual(['draft', 'active']);
    await expect(sql.query('UPDATE audit_events SET action = $1 WHERE object_id = $2', ['x', c.id])).rejects.toThrow(/append-only/);
    await expect(sql.query('DELETE FROM audit_events WHERE object_id = $1', [c.id])).rejects.toThrow(/append-only/);
  });

  it('request role cannot forge another actor in the audit log', async () => {
    const client = await sql.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE lefa_app');
      await client.query("SELECT set_config('app.user_id', $1, true)", [owner.userId]);
      await expect(client.query("INSERT INTO audit_events (actor_id, action, object_type) VALUES ($1, 'x', 'y')", [mod.userId]))
        .rejects.toThrow(/row-level security/);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });
});
