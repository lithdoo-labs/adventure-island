// Canonicalize only render references. Simulation retains every WZ action/frame
// identifier for contact validation. PNG versions are digests of the actual bytes.
export function renderActions(template) {
  if (!template.shareBodies) return template.actions;
  const seen = new Map();
  const result = structuredClone(template.actions);
  for (const name of Object.keys(result).sort()) for (const frame of result[name].frames) {
    const { namespace, contentVersion } = frame.resource;
    const key = [namespace, contentVersion, frame.width, frame.height].join(':');
    if (!seen.has(key)) seen.set(key, frame.resource);
    else frame.resource = seen.get(key);
  }
  return result;
}
