import db from '../db.js';
import { getPlaceDetails, searchLandscapingBusinesses } from './googlePlaces.js';
import { computeLeadScore } from './leadScore.js';
import { mineReviewMentions } from './reviewMining.js';

export async function refreshLeadGoogle(leadId, apiKey) {
  const lead = db.prepare('SELECT * FROM leads WHERE id = ?').get(leadId);
  if (!lead) throw new Error('Lead not found');

  let place = null;
  if (lead.google_place_id) {
    place = await getPlaceDetails(lead.google_place_id, apiKey);
  } else if (lead.company_name) {
    const results = await searchLandscapingBusinesses(
      lead.company_name,
      [lead.city, lead.state, lead.zip].filter(Boolean).join(' '),
      apiKey,
      { maxResultCount: 1 }
    );
    place = results[0];
  }

  if (!place) throw new Error('Could not find Google listing');

  const reviewMentions = mineReviewMentions(place.reviews || place.reviewText);

  db.prepare(`
    UPDATE leads SET
      google_rating = ?, google_review_count = ?, google_status = ?,
      google_place_id = COALESCE(?, google_place_id),
      google_maps_url = COALESCE(?, google_maps_url),
      phone = COALESCE(?, phone),
      review_mentions = ?,
      updated_at = datetime('now')
    WHERE id = ?
  `).run(
    place.googleRating ?? place.rating,
    place.googleReviewCount ?? place.userRatingCount ?? 0,
    place.googleStatus ?? place.businessStatus,
    place.placeId,
    place.googleMapsUrl,
    place.phone,
    reviewMentions,
    leadId
  );

  const updated = db.prepare('SELECT * FROM leads WHERE id = ?').get(leadId);
  db.prepare('UPDATE leads SET lead_score = ? WHERE id = ?').run(computeLeadScore(updated), leadId);
  return db.prepare('SELECT * FROM leads WHERE id = ?').get(leadId);
}
