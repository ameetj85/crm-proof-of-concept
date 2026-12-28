import { adminClient, jwtClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { ac, roles } from "@/lib/permissions";

export const authClient = createAuthClient({
  plugins: [jwtClient(), adminClient({ ac, roles })],
});
