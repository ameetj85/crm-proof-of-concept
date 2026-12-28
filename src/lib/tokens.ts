import { createHash, randomBytes } from "node:crypto";

/** Random 256-bit token. Store only its hash, so a leaked database can't be used to sign up or post leads. */
export const newToken = () => randomBytes(32).toString("base64url");
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
