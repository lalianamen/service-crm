import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { safeNext } from "@/lib/paths";
import { getSupabase } from "@/lib/supabase/server";

/** Links from confirmation and password emails land here. */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  if (code) {
    const supabase = await getSupabase();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(env.appUrl + safeNext(request.nextUrl.searchParams.get("next")));
  }
  return NextResponse.redirect(`${env.appUrl}/login?error=link_expired`);
}
