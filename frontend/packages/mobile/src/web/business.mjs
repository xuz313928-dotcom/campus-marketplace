export function marketScenes(rows, target) {
 const destinations = new Set();
 return rows.filter(row => {
  const path = target(row);
  if (!path || destinations.has(path) || !(row.desktopImageUrl || row.imageUrl)) return false;
  destinations.add(path);
  return true;
 }).slice(0, 6);
}

export function headerPosition(before, current, mode) {
 if (current < 110) return 'full';
 if (current > before + 4) return 'away';
 if (current < before - 4) return 'compact';
 return mode;
}

// One pass takes 5.2 seconds per tile. Include the trailing gap in every copy
// so the first frame and the last frame coincide even on fractional widths.
export function galleryRows(items) {
 const unique = [...new Map(items.map(item => [item.path, item])).values()];
 const half = Math.ceil(unique.length / 2);
 return [unique.slice(0, half), unique.slice(half)].filter(cards => cards.length).map(cards => ({
  cards,
  copies: 1 + Math.ceil(5 / cards.length),
  duration: cards.length * 5.2
 }));
}
