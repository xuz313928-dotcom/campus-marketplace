// Explicitly opening the marketplace differs from returning with the Back button.
let entryVersion = 0;
let marketCategory;
export function markMarketEntry() { entryVersion++; }
export function marketEntryVersion() { return entryVersion; }

export function selectMarketCategory(id) { marketCategory = id; }
export function takeMarketCategory() {
  const selected = marketCategory;
  marketCategory = undefined;
  return selected;
}
