import { Inject, Injectable } from '@nestjs/common';
import { audit } from '../../audit.js';
import { LICENSE_VERSION, TERMS_VERSION } from '../../commerce/versions.js';
import type { User } from '../../core/context.js';
import { Db } from '../../db.js';
import { HttpError, notFound } from '../../errors.js';
import type { GrantInput, OnboardingInput } from './commerce.schemas.js';
import { mapSeller } from './commerce.views.js';

/** Seller onboarding (COMR-02) and the creator's license grants that make a work sellable. */
@Injectable()
export class SellersService {
  constructor(@Inject(Db) private readonly db: Db) {}

  me(actor: User) {
    return this.db.asActor(actor, async (tx) => {
      const s = (await tx.query('SELECT * FROM seller_accounts WHERE user_id = $1', [actor.userId])).rows[0];
      return { seller: s ? mapSeller(s) : null, termsVersion: TERMS_VERSION };
    });
  }

  onboard(actor: User, b: OnboardingInput) {
    if (b.termsVersion !== TERMS_VERSION) throw new HttpError(409, 'terms_changed', '판매자 약관이 바뀌었어요. 새 약관을 확인해 주세요.');
    if (b.businessType === 'business' && !b.businessNumber) throw new HttpError(400, 'bad_request', '사업자는 사업자등록번호가 필요해요.');
    return this.db.asActor(actor, async (tx) => {
      const ref = `sandbox:acct_****${b.accountLast4}`;
      const { rows } = await tx.query(
        `INSERT INTO seller_accounts (user_id, display_name, business_type, legal_name, business_number, mail_order_number, settlement_ref, terms_version)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (user_id) DO UPDATE SET display_name = EXCLUDED.display_name, business_type = EXCLUDED.business_type,
           legal_name = EXCLUDED.legal_name, business_number = EXCLUDED.business_number, mail_order_number = EXCLUDED.mail_order_number,
           settlement_ref = EXCLUDED.settlement_ref, terms_version = EXCLUDED.terms_version, agreed_at = now()
         RETURNING *`,
        [actor.userId, b.displayName, b.businessType, b.legalName, b.businessNumber, b.mailOrderNumber, ref, b.termsVersion]);
      await audit(tx, { actorId: actor.userId, action: 'seller.onboarded', objectType: 'seller_account', objectId: rows[0].id, metadata: { businessType: b.businessType, termsVersion: b.termsVersion } });
      return { seller: mapSeller(rows[0]) };
    });
  }

  grants(actor: User, creationId: string) {
    return this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query('SELECT * FROM creator_license_grants WHERE creation_id = $1 ORDER BY created_at DESC', [creationId]);
      return {
        agreementVersion: LICENSE_VERSION,
        items: rows.map((g) => ({ id: g.id, scopes: g.scopes, territory: g.territory, beginsAt: g.begins_at, endsAt: g.ends_at, endedAt: g.ended_at, agreementVersion: g.agreement_version, createdAt: g.created_at })),
      };
    });
  }

  async grant(actor: User, creationId: string, b: GrantInput) {
    if (b.agreementVersion !== LICENSE_VERSION) throw new HttpError(409, 'terms_changed', '이용허락 조건이 바뀌었어요. 다시 확인해 주세요.');
    const g = await this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        'INSERT INTO creator_license_grants (creation_id, granted_by, scopes, territory, ends_at, agreement_version) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *',
        [creationId, actor.userId, b.scopes, b.territory, b.endsAt, b.agreementVersion]);
      await audit(tx, { actorId: actor.userId, action: 'license.granted', objectType: 'creation', objectId: creationId, metadata: { scopes: b.scopes, territory: b.territory, endsAt: b.endsAt } });
      return rows[0];
    });
    return { id: g.id, scopes: g.scopes, territory: g.territory, endsAt: g.ends_at };
  }

  endGrant(actor: User, id: string) {
    return this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query('UPDATE creator_license_grants SET ended_at = now() WHERE id = $1 AND ended_at IS NULL RETURNING creation_id', [id]);
      if (!rows[0]) throw notFound();
      await audit(tx, { actorId: actor.userId, action: 'license.ended', objectType: 'creation', objectId: rows[0].creation_id });
      return { ok: true };
    });
  }
}
