import { copyFile, cp, mkdir, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";

/** The map inventory and map FSDB tables are build inputs alongside the published closure. */
export async function copyPwaContentInputs(sourceRoot, fixtureRoot, contentSources) {
  const fsdb = join("content", "[FSDB]adventure");
  for (const entry of await readdir(join(sourceRoot, fsdb), { withFileTypes: true })) {
    if (entry.isDirectory() && /^\[(struct|group)\]map\./u.test(entry.name)) {
      await cp(join(sourceRoot, fsdb, entry.name), join(fixtureRoot, fsdb, entry.name), { recursive: true });
    }
  }
  for (const file of ["scripts/wz_fsdb/village-walk-map-ids.txt", ...contentSources]) {
    const dest = join(fixtureRoot, file);
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(join(sourceRoot, file), dest);
  }
}
