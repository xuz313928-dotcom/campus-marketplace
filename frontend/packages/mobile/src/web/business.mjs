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
