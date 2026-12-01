import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

/** Server Supabase client acting as the signed-in user (RLS applies). */
export async function supabaseServer() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (toSet) => {
          try {
            toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Called from a context that can't set cookies; the proxy refreshes sessions.
          }
        },
      },
    }
  );
}

/**
 * Admin client (service role). Server-only. Used for writes the user must not be
 * able to fake: spaced-repetition state, attempts, scores, badges, usage caps.
 */
export function supabaseAdmin() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Returns the signed-in user's id or throws a 401. */
export async function requireUserId(): Promise<string> {
  const sb = await supabaseServer();
  const { data, error } = await sb.auth.getUser();
  if (error || !data.user) throw new HttpError(401, "Sign in to keep going.");
  return data.user.id;
}

export const LIMITS = { uploads: 20, ai_calls: 150 } as const;

/** Counts one unit of usage against today's cap. Throws 429 when the cap is hit. */
export async function spend(userId: string, kind: keyof typeof LIMITS) {
  const { data, error } = await supabaseAdmin().rpc("bump_usage", {
    p_user: userId,
    p_kind: kind,
    p_limit: LIMITS[kind],
  });
  if (error) throw new Error(error.message);
  if (!data) {
    throw new HttpError(
      429,
      kind === "uploads"
        ? `You've added ${LIMITS.uploads} sets of notes today. Uploads reset at midnight.`
        : "You've hit today's study limit. It resets at midnight, so come back tomorrow."
    );
  }
}

export function errorResponse(e: unknown) {
  if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
  console.error(e);
  const msg = e instanceof Error ? e.message : "Something broke on our end.";
  return Response.json({ error: msg }, { status: 500 });
}
