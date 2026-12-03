/** Resource dependencies from existing validated component input, never from DOM attributes. */
const renderDependencyCache = new WeakMap();
export function collectRenderResources(data) {
  if (!data || typeof data !== "object") return [];
  const cached = renderDependencyCache.get(data);
  if (cached) return cached;
  const resources = new Map();
  const visit = (value) => {
    if (!value || typeof value !== "object") return;
    if (value.resource?.namespace && value.resource?.key && value.resource?.contentVersion) {
      const ref = value.resource;
      resources.set(`${ref.namespace}\0${ref.key}\0${ref.contentVersion}`, {
        resource: ref, width: value.pageWidth ?? value.width, height: value.pageHeight ?? value.height,
      });
    }
    for (const [key, child] of Object.entries(value)) if (key !== "resource") visit(child);
  };
  visit(data);
  const result = [...resources.values()];
  renderDependencyCache.set(data, result);
  return result;
}
