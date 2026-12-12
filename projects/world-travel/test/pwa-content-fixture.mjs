import { copyFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";

/** The map inventory is a build input alongside the FSDB. Only the derived content ships. */
export async function copyPwaContentInputs(sourceRoot, fixtureRoot, contentSources) {
  for (const file of ["scripts/wz_fsdb/village-walk-map-ids.txt", ...contentSources]) {
    const dest = join(fixtureRoot, file);
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(join(sourceRoot, file), dest);
  }
}
