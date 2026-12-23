import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

const PUBLIC = ["/login", "/signup", "/forgot-password", "/reset-password", "/login/", "/invite/", "/d/", "/api/auth/callback/google", "/api/v1/", "/api/mcp", "/api/voice/"];

/**
 * Sends people without a session cookie to the login page and back to where they were going.
 * It is a convenience, not a lock: pages, actions and the database each check the session and the rights.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (getSessionCookie(request, { cookiePrefix: "crm" })) return NextResponse.next();
  if (PUBLIC.some((p) => pathname === p || (p.endsWith("/") && pathname.startsWith(p)))) return NextResponse.next();
  const url = new URL("/login", request.url);
  if (pathname !== "/") url.searchParams.set("next", pathname + search);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|manifest.webmanifest|icons/|icon|apple-icon|favicon.ico).*)"],
};
