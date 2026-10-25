import { mediaUrl } from '../shared/common.js';

// Response shapes shared across build domains.

export const mapReview = (r: Record<string, any>) => ({
  id: r.id, accuracy: r.accuracy, difficulty: r.difficulty, buildMinutes: r.build_minutes, comment: r.comment,
  visibility: r.visibility, tagCreator: r.tag_creator, state: r.state, createdAt: r.created_at, updatedAt: r.updated_at,
  photoUrl: mediaUrl(r.media_asset_id, 'large'), photoThumbUrl: mediaUrl(r.media_asset_id, 'thumb'),
});
