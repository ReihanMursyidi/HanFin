import "server-only";

import { createHash } from "node:crypto";

export function hashTelegramLinkToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
