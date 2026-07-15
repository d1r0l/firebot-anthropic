import { jsonDb } from "@oceanity/firebot-helpers/firebot";
import { logger } from "@oceanity/firebot-helpers/firebot";
import { getErrorMessage } from "@oceanity/firebot-helpers/string";
import { JsonDB } from "node-json-db";
import * as path from "path";

export type CachedCategoryMatch = {
  categoryId: string;
  categoryName: string;
  boxArtUrl: string;
};

let db: JsonDB | undefined;

export function initCategoryCache(scriptDataDir: string): void {
  const dbPath = path.join(scriptDataDir, "twitchCategoryCache.json");

  // @ts-expect-error ts18046: jsonDb is typed as unknown by firebot-helpers
  db = new jsonDb(dbPath, true, true);
}

function keyFor(windowTitle: string): string {
  return Buffer.from(windowTitle).toString("base64url");
}

export async function getCachedCategoryMatchAsync(
  windowTitle: string
): Promise<CachedCategoryMatch | undefined> {
  if (!db) return undefined;

  try {
    return await db.getData(`/${keyFor(windowTitle)}`);
  } catch {
    return undefined;
  }
}

export async function setCachedCategoryMatchAsync(
  windowTitle: string,
  match: CachedCategoryMatch
): Promise<void> {
  if (!db) return;

  try {
    await db.push(`/${keyFor(windowTitle)}`, match, true);
  } catch (error) {
    logger.warn(
      `Failed to write Twitch category cache entry: ${getErrorMessage(error)}`
    );
  }
}

export async function clearCategoryCacheAsync(): Promise<void> {
  if (!db) return;

  try {
    await db.push("/", {}, true);
  } catch (error) {
    logger.warn(
      `Failed to clear Twitch category cache: ${getErrorMessage(error)}`
    );
  }
}
