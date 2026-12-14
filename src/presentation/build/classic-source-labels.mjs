// Keep the original source labels in the classic scripts. Only rewrite
// esbuild's standalone module comments, including NPC's relative prefix.
const formerPaths = new Map([
  ["resources/resource-read-pool.mjs", "ms-field/src/resource-read-pool.mjs"],
  ["resources/render-resource-service.mjs", "ms-field/src/render-resource-service.mjs"],
  ["resources/decoded-resource-owner.mjs", "ms-avatar/src/decoded-resource-owner.mjs"],
  ["rendering/render-preparation.mjs", "ms-field/src/render-preparation.mjs"],
  ["rendering/paint-coordinator.mjs", "ms-avatar/src/paint-coordinator.mjs"],
]);

export function restoreClassicSourceLabels(script) {
  return script.replace(/^([ \t]*\/\/ (?:\.\.\/\.\.\/)?)src\/presentation\/(\S+\.mjs)$/gm,
    (line, prefix, path) => {
      const previous = path.startsWith("components/") ? path.slice("components/".length) : formerPaths.get(path);
      return previous ? prefix + "msc/components/" + previous : line;
    });
}
