import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Next 16's replacement for middleware.ts. This only checks that a session cookie exists, to
 * redirect signed-out visitors early. The real check is requireUser() in every page and action.
 */
export function proxy(request: NextRequest) {
  if (getSessionCookie(request)) return NextResponse.next();
  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/contacts/:path*",
    "/companies/:path*",
    "/deals/:path*",
    "/tasks/:path*",
    "/leads/:path*",
    "/onboarding/:path*",
    "/reports/:path*",
    "/admin/:path*",
    "/account/:path*",
    "/search/:path*",
    "/products/:path*",
    "/quotes/:path*",
  ],
};
