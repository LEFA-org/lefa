import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makePdf } from '../src/dev/pdf-writer.js';
import {
  approveRights, draftBuildRelease, guest, makeApp, newCreation, publish, publishedBuild, SAMPLE_PDF, seedCatalog, signup, sql,
  upload, uploadInstructions, uploadModel, type Client,
} from './helpers.js';

// PRD S2 §9 gates.
let app: FastifyInstance;
let owner: Client, mod: Client, visitor: Client;
const FULL = { photo_display: true, model_publish: true, instructions_distribution: true, paid_sale: false, physical_kit: false };

beforeAll(async () => {
  app = await makeApp();
  owner = await signup(app, ['creator']);
  mod = await signup(app, ['moderator']);
  visitor = await signup(app);
  await seedCatalog();
});
afterAll(async () => { await app.close(); });

const readiness = async (c: Client, releaseId: string) =>
  Object.fromEntries((await c.req('GET', `/api/v1/releases/${releaseId}/readiness`)).json().items.map((i: any) => [i.kind, i]));

describe('upload validation for build files (BLD-01)', () => {
  it('rejects unreadable PDFs, keeps .io unparsed, records failed LDraw parses without blocking', async () => {
    const truncated = SAMPLE_PDF.subarray(0, SAMPLE_PDF.length - 120);
    const bad = await upload(owner, truncated, { filename: 'broken.pdf', mime: 'application/pdf', purpose: 'instructions' });
    expect(bad.put!.json().error.code).toBe('file_pdf_unreadable');
    expect((await upload(owner, Buffer.from('MZ\x90\x00binary'), { filename: 'x.ldr', mime: 'application/x-ldraw', purpose: 'model' })).put!.statusCode).toBe(422);

    const c = await newCreation(owner, 'io 모델');
    const rel = (await owner.req('POST', `/api/v1/creations/${c.id}/releases`, { version: '0.1' })).json();
    const zip = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(40, 1)]);
    const io = await upload(owner, zip, { filename: 'model.io', mime: 'application/x-bricklink-studio', purpose: 'model' });
    const attachIo = await owner.req('POST', `/api/v1/releases/${rel.id}/assets`, { assetId: io.assetId, kind: 'model' });
    expect(attachIo.json().parseState).toBe('unsupported');
    const broken = await uploadModel(owner, '0 just a comment\n0 another\n', 'empty.ldr');
    const attachBroken = await owner.req('POST', `/api/v1/releases/${rel.id}/assets`, { assetId: broken, kind: 'model' });
    expect(attachBroken.json().parseState).toBe('failed');
    expect(attachBroken.json().parseError).toContain('부품 참조');
  });
});

describe('BOM: model extraction, CSV, validation (BLD-02, BLD-04, BLD-07)', () => {
  it('auto-parsed model totals match the BOM and BOM accuracy passes; edits that diverge fail', async () => {
    const c = await newCreation(owner, '탑');
    const id = await draftBuildRelease(owner, c.id);
    const bom = (await owner.req('GET', `/api/v1/releases/${id}/bom`)).json().rows;
    expect(bom.map((r: any) => [r.partId, r.colorId, r.quantity])).toEqual([['3001', 1, 1], ['3001', 4, 2], ['3003', 14, 2]]);
    expect(bom.every((r: any) => r.known.part && r.known.color)).toBe(true);
    await owner.req('POST', `/api/v1/releases/${id}/validate`, {});
    let checks = await readiness(owner, id);
    expect(checks.file_integrity.state).toBe('pass');
    expect(checks.bom_accuracy.state).toBe('pass');
    expect(checks.instructions_consistency.state).toBe('unknown'); // never auto-pass
    expect(checks.physical_build.state).toBe('unverified');
    expect(checks.rights_scope.state).toBe('blocked');
    expect(checks.purchase_availability.state).toBe('unknown');

    await owner.req('PUT', `/api/v1/releases/${id}/bom`, { rows: [{ partId: '3001', colorId: 4, quantity: 3 }] });
    await owner.req('POST', `/api/v1/releases/${id}/validate`, {});
    checks = await readiness(owner, id);
    expect(checks.bom_accuracy.state).toBe('fail');
    expect(checks.bom_accuracy.details.changed[0]).toMatchObject({ partId: '3001', colorId: 4, from: 2, to: 3 });
  });

  it('PDF-only releases show bom accuracy and instructions consistency as unknown', async () => {
    const c = await newCreation(owner, 'PDF만');
    const rel = (await owner.req('POST', `/api/v1/creations/${c.id}/releases`, { version: '1.0' })).json();
    await owner.req('POST', `/api/v1/releases/${rel.id}/assets`, { assetId: await uploadInstructions(owner), kind: 'instructions' });
    await owner.req('PUT', `/api/v1/releases/${rel.id}/bom`, { rows: [{ partId: '3001', colorId: 4, quantity: 2 }] });
    await owner.req('POST', `/api/v1/releases/${rel.id}/validate`, {});
    const checks = await readiness(owner, rel.id);
    expect(checks.bom_accuracy.state).toBe('unknown');
    expect(checks.instructions_consistency.state).toBe('unknown');
    expect(checks.file_integrity.state).toBe('pass');
    const detail = (await owner.req('GET', `/api/v1/releases/${rel.id}`)).json();
    expect(detail.instructions[0].pageCount).toBe(3);
  });

  it('CSV import validates rows, separates unknown IDs, previews before applying', async () => {
    const c = await newCreation(owner, 'CSV');
    const rel = (await owner.req('POST', `/api/v1/creations/${c.id}/releases`, { version: '1.0' })).json();
    const csv = 'part_id,color_id,quantity,optional\n3001,4,2,false\n3001,4,1,false\n3003,14,0,false\nzz999,4,1,false\n';
    const preview = (await owner.req('POST', `/api/v1/releases/${rel.id}/bom/import`, { source: 'csv', csv })).json();
    expect(preview.applied).toBe(false);
    expect(preview.errors.map((e: any) => [e.line, e.code])).toEqual([[3, 'duplicate'], [4, 'qty']]);
    expect(preview.unknown).toEqual([{ partId: 'zz999', colorId: 4 }]);
    expect((await owner.req('POST', `/api/v1/releases/${rel.id}/bom/import`, { source: 'csv', csv, apply: true })).statusCode).toBe(422);
    expect((await owner.req('GET', `/api/v1/releases/${rel.id}/bom`)).json().rows).toHaveLength(0);
    expect((await owner.req('POST', `/api/v1/releases/${rel.id}/bom/import`, { source: 'csv', csv: 'part,qty\n3001,1\n' })).json().errors[0].code).toBe('header');
  });

  it('export then re-import of the same version gives identical quantities', async () => {
    const c = await newCreation(owner, '왕복');
    const id = await draftBuildRelease(owner, c.id);
    await owner.req('PUT', `/api/v1/releases/${id}/bom`, {
      rows: [{ partId: '3001', colorId: 4, quantity: 2 }, { partId: '3001', colorId: 1, quantity: 1 }, { partId: '3003', colorId: 14, quantity: 2 },
             { partId: '3004', colorId: 0, quantity: 4, optional: true, notes: '예비, "여분" 포함' }],
    });
    const csv = (await owner.req('GET', `/api/v1/releases/${id}/bom?format=csv`));
    expect(csv.headers['content-disposition']).toContain('.csv');
    const back = (await owner.req('POST', `/api/v1/releases/${id}/bom/import`, { source: 'csv', csv: csv.body })).json();
    expect(back.errors).toEqual([]);
    expect(back.diff.identical).toBe(true);
    expect(back.rows.find((r: any) => r.optional).notes).toBe('예비, "여분" 포함');
  });
});

describe('publishing, rights gates and downloads (BLD-03, §7 atomic publish, §9)', () => {
  it('publish is refused atomically until rights for instruction distribution are approved', async () => {
    const c = await newCreation(owner, '권리 대기');
    await publish(owner, c.id);
    const id = await draftBuildRelease(owner, c.id);
    expect((await owner.req('POST', `/api/v1/releases/${id}/submit-review`, {})).statusCode).toBe(200);
    const refused = await mod.req('PATCH', `/api/v1/admin/reviews/releases/${id}`, { status: 'published', note: '시도' });
    expect(refused.statusCode).toBe(422);
    expect(refused.json().error.message).toContain('설명서 배포 권리 승인');
    expect((await sql.query('SELECT status FROM creation_releases WHERE id = $1', [id])).rows[0].status).toBe('in_review');
    expect((await sql.query('SELECT count(*)::int AS n FROM release_diffs WHERE new_release_id = $1', [id])).rows[0].n).toBe(0);
    await approveRights(owner, mod, c.id, FULL);
    expect((await mod.req('PATCH', `/api/v1/admin/reviews/releases/${id}`, { status: 'published', note: '승인' })).statusCode).toBe(200);
  });

  it('submit needs instructions + BOM + passing integrity', async () => {
    const c = await newCreation(owner, '빈 릴리즈');
    const rel = (await owner.req('POST', `/api/v1/creations/${c.id}/releases`, { version: '1.0' })).json();
    const res = await owner.req('POST', `/api/v1/releases/${rel.id}/submit-review`, {});
    expect(res.statusCode).toBe(422);
    expect(res.json().error.message).toMatch(/설명서.*부품표/);
  });

  it('visitors see the build CTA, download the PDF and CSV, and view the packed model', async () => {
    const { creation, releaseId } = await publishedBuild(owner, mod, '공개 빌드');
    const d = (await guest(app).req('GET', `/api/v1/creations/${creation.slug}`)).json();
    expect(d.build).toMatchObject({ available: true, releaseId, version: '1.0' });
    const rel = (await guest(app).req('GET', `/api/v1/releases/${releaseId}`)).json();
    expect(rel.permissions.downloadInstructions).toBe(true);
    const pdf = await guest(app).req('GET', rel.instructions[0].fileUrl);
    expect(pdf.statusCode).toBe(200);
    expect(pdf.headers['content-disposition']).toMatch(/^attachment/);
    expect((await guest(app).req('GET', `/api/v1/releases/${releaseId}/bom?format=csv`)).statusCode).toBe(200);
    if (process.env.LDRAW_DIR) {
      expect(rel.model.viewer).toBeTruthy();
      const packed = await guest(app).req('GET', rel.model.viewer);
      expect(packed.body).toContain('0 FILE 3001.dat');
    }
  });

  it('separate scopes: instructions without model_publish keeps the 3D model private; revoking rights blocks downloads', async () => {
    const c = await newCreation(owner, '범위 분리');
    await publish(owner, c.id);
    const rightsId = await approveRights(owner, mod, c.id, { ...FULL, model_publish: false });
    const id = await draftBuildRelease(owner, c.id);
    await owner.req('POST', `/api/v1/releases/${id}/submit-review`, {});
    await mod.req('PATCH', `/api/v1/admin/reviews/releases/${id}`, { status: 'published', note: 'ok' });
    expect((await guest(app).req('GET', `/api/v1/releases/${id}/model/packed`)).statusCode).toBe(403);
    expect((await owner.req('GET', `/api/v1/releases/${id}/model/packed`)).statusCode).toBe(process.env.LDRAW_DIR ? 200 : 404);
    const rel = (await guest(app).req('GET', `/api/v1/releases/${id}`)).json();
    expect((await guest(app).req('GET', rel.instructions[0].fileUrl)).statusCode).toBe(200);
    await mod.req('PATCH', `/api/v1/admin/reviews/rights/${rightsId}`, { reviewState: 'revoked', note: '이의 제기' });
    expect((await guest(app).req('GET', rel.instructions[0].fileUrl)).statusCode).toBe(403);
    expect((await guest(app).req('GET', `/api/v1/creations/${c.slug}`)).json().build.available).toBe(false);
    expect((await owner.req('GET', rel.instructions[0].fileUrl)).statusCode).toBe(200);
  });

  it('after publishing, BOM edits need a new release; the old one and its files stay intact; diff is recorded', async () => {
    const { creation, releaseId } = await publishedBuild(owner, mod, '버전 관리');
    expect((await owner.req('PUT', `/api/v1/releases/${releaseId}/bom`, { rows: [{ partId: '3001', colorId: 4, quantity: 9 }] })).statusCode).toBe(403);
    expect((await owner.req('POST', `/api/v1/releases/${releaseId}/bom/import`, { source: 'model', apply: true })).statusCode).toBe(403);
    // Not even the owner DB connection (ops SQL) can rewrite a published BOM.
    await expect(sql.query('UPDATE part_requirements SET quantity = 99 WHERE release_id = $1', [releaseId])).rejects.toThrow(/immutable/);
    await expect(sql.query('DELETE FROM instruction_assets WHERE release_id = $1', [releaseId])).rejects.toThrow(/immutable/);

    const v11 = (await owner.req('POST', `/api/v1/creations/${creation.id}/releases`, { version: '1.1', changelog: '지붕 보강', fromReleaseId: releaseId })).json();
    const copied = (await owner.req('GET', `/api/v1/releases/${v11.id}`)).json();
    expect(copied.instructions).toHaveLength(1);
    expect(copied.bom.rows).toHaveLength(3);
    await owner.req('PUT', `/api/v1/releases/${v11.id}/bom`, {
      rows: [{ partId: '3001', colorId: 4, quantity: 2 }, { partId: '3001', colorId: 1, quantity: 1 }, { partId: '3003', colorId: 14, quantity: 4 }],
    });
    expect((await owner.req('POST', `/api/v1/releases/${v11.id}/submit-review`, {})).statusCode).toBe(200);
    expect((await mod.req('PATCH', `/api/v1/admin/reviews/releases/${v11.id}`, { status: 'published', note: 'v1.1' })).statusCode).toBe(200);

    const old = (await guest(app).req('GET', `/api/v1/releases/${releaseId}`)).json();
    expect(old.bom.rows.find((r: any) => r.partId === '3003').quantity).toBe(2);
    expect((await guest(app).req('GET', old.instructions[0].fileUrl)).statusCode).toBe(200);
    const fresh = (await guest(app).req('GET', `/api/v1/releases/${v11.id}`)).json();
    expect(fresh.diff.bom.changed).toEqual([{ partId: '3003', colorId: 14, from: 2, to: 4 }]);
    expect(fresh.diff.instructions.changed).toBe(false);
    expect((await guest(app).req('GET', `/api/v1/creations/${creation.slug}`)).json().build.version).toBe('1.1');
  });
});

describe('readiness reviews (BLD-08, §6)', () => {
  it('physical build: creator self-report is distinct from staff review; only staff set human checks', async () => {
    const { releaseId } = await publishedBuild(owner, mod, '실물 증빙');
    const photo = await upload(owner, (await import('./helpers.js')).png(), { filename: 'built.png', mime: 'image/png', purpose: 'build_evidence' });
    await owner.req('POST', `/api/v1/releases/${releaseId}/physical-evidence`, { assetId: photo.assetId, notes: '직접 조립 완료' });
    let checks = await readiness(guest(app), releaseId);
    expect(checks.physical_build).toMatchObject({ state: 'evidenced', source: 'creator', reviewed: false });
    expect((await owner.req('PATCH', `/api/v1/admin/releases/${releaseId}/readiness/physical_build`, { state: 'evidenced', notes: 'self' })).statusCode).toBe(403);
    await mod.req('PATCH', `/api/v1/admin/releases/${releaseId}/readiness/physical_build`, { state: 'evidenced', notes: '사진 대조 완료' });
    await mod.req('PATCH', `/api/v1/admin/releases/${releaseId}/readiness/instructions_consistency`, { state: 'pass', notes: '1~3단계 수동 대조' });
    expect((await mod.req('PATCH', `/api/v1/admin/releases/${releaseId}/readiness/instructions_consistency`, { state: 'evidenced', notes: 'x' })).statusCode).toBe(422);
    expect((await mod.req('PATCH', `/api/v1/admin/releases/${releaseId}/readiness/bom_accuracy`, { state: 'pass', notes: 'x' })).statusCode).toBe(422);
    checks = await readiness(guest(app), releaseId);
    expect(checks.physical_build).toMatchObject({ source: 'staff', reviewed: true });
    expect(checks.instructions_consistency.state).toBe('pass');
    // Re-validation never overwrites human verdicts.
    await owner.req('POST', `/api/v1/releases/${releaseId}/validate`, {});
    expect((await readiness(owner, releaseId)).instructions_consistency.state).toBe('pass');
  });

  it('a different PDF with fewer pages is readable and counted', async () => {
    const two = makePdf([{ title: 'A' }, { title: 'B' }]);
    const id = await uploadInstructions(owner, two);
    expect((await owner.req('GET', `/api/v1/assets/${id}`)).json().pageCount).toBe(2);
  });

  it('visitors cannot see draft releases or their files', async () => {
    const c = await newCreation(owner, '비공개 릴리즈');
    await publish(owner, c.id);
    const id = await draftBuildRelease(owner, c.id);
    expect((await visitor.req('GET', `/api/v1/releases/${id}`)).statusCode).toBe(404);
    expect((await visitor.req('GET', `/api/v1/releases/${id}/bom?format=csv`)).statusCode).toBe(404);
  });
});
