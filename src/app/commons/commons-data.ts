import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { CommonsPage } from "./commons-types";

/** What scripts/build-commons.mjs wrote for the page, or null before it ran
 *  (`npm run commons` fetches legalese/commons and builds it). */
export function loadCommons(): CommonsPage | null {
  const file = join(process.cwd(), ".commons-build", "page.json");
  if (!existsSync(file)) return null;
  return JSON.parse(readFileSync(file, "utf8")) as CommonsPage;
}
