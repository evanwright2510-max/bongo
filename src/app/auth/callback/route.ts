import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

/** Google sign-in lands here; swap the code for a session, then go home. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (code) {
    const sb = await supabaseServer();
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL("/home", url.origin));
  }
  return NextResponse.redirect(new URL("/?error=signin", url.origin));
}
