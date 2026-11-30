export function availableTags(tags) {
  return (Array.isArray(tags) ? tags : []).filter(tag => tag && tag.enabled !== false && tag.id != null && tag.name);
}
export function selectedTagIds(ids, tags) {
  const allowed = new Map(availableTags(tags).map(tag => [String(tag.id), tag.id]));
  return [...new Set((Array.isArray(ids) ? ids : []).map(String))].filter(id => allowed.has(id)).slice(0, 10).map(id => allowed.get(id));
}
