/** Type 3 uses the automatic collection, not the ordinary Up rectangle.
 * CMS079 range properties; missing 100/100 defaults cross-checked with OpenMS.
 * GMS062 separately confirms the automatic update path and default ±50 box.
 */
export function playerInAutomaticPortal(player, portal) {
  const halfX = Math.trunc((portal.hRange ?? 100) / 2);
  const halfY = Math.trunc((portal.vRange ?? 100) / 2);
  const x = Math.trunc(player.worldX), y = Math.trunc(player.worldY);
  return x >= portal.x - halfX && x < portal.x + halfX
    && y >= portal.y - halfY && y < portal.y + halfY;
}

function overlapping(index, player) {
  return (index?.entries ?? []).filter(p => p.enabled && p.type === 3 && playerInAutomaticPortal(player, p))
    .sort((a, b) => b.sourceOrder - a.sourceOrder);
}

/** Runtime-local admission memory, separate from persisted map content.
 * One attempt per continuous overlap (including failure). Arrival overlaps are
 * suppressed until exit to prevent reciprocal automatic portals bouncing back.
 * These rearming rules are browser transaction policy, not native retry timing.
 */
export function createAutomaticPortalGate() {
  return automaticPortalGate(new Set());
}

function automaticPortalGate(attempted) {
  const key = (index, p) => `${index.mapId}:${p.sourceOrder}`;
  return {
    fork() { return automaticPortalGate(new Set(attempted)); },
    poll(index, player, blocked = false) {
      const entries = overlapping(index, player);
      const keys = new Set(entries.map(p => key(index, p)));
      attempted = new Set([...attempted].filter(k => keys.has(k)));
      if (blocked) return null;
      const candidate = entries.find(p => !attempted.has(key(index, p)));
      if (candidate) attempted = keys;
      return candidate ?? null;
    },
    arrive(index, player) {
      attempted = new Set(overlapping(index, player).map(p => key(index, p)));
    },
  };
}
