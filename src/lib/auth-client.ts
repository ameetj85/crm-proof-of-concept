import { adminClient, jwtClient, twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { ac, roles } from "@/lib/permissions";

export const authClient = createAuthClient({
  plugins: [jwtClient(), twoFactorClient(), adminClient({ ac, roles })],
});
