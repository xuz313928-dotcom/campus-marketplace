// Shared exclusion for real-account projections. Controlled test actors keep
// their own isolated projection so acceptance workflows remain testable.
export const realTrade=(alias='r')=>`NOT EXISTS(SELECT 1 FROM users qa WHERE qa.id IN (${alias}.owner_id,${alias}.peer_id) AND json_extract(qa.profile,'$.qaCohort') IS NOT NULL)`;
export const realCreditEvent=(alias='e')=>`NOT EXISTS(SELECT 1 FROM users qa WHERE qa.id IN (${alias}.user_id,${alias}.opponent_id) AND json_extract(qa.profile,'$.qaCohort') IS NOT NULL)`;
