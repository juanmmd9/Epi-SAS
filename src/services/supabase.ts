import { createClient } from "@supabase/supabase-js";

/** Lee variables de entorno en Vite (navegador) o en scripts Node (tsx). */
function leerEnv(nombre: "VITE_SUPABASE_URL" | "VITE_SUPABASE_ANON_KEY"): string | undefined {
  const desdeVite = import.meta.env?.[nombre];
  if (typeof desdeVite === "string" && desdeVite.length > 0) return desdeVite;

  const proceso = globalThis as {
    process?: { env?: Record<string, string | undefined> };
  };
  const desdeNode = proceso.process?.env?.[nombre];
  if (typeof desdeNode === "string" && desdeNode.length > 0) return desdeNode;

  return undefined;
}

const supabaseUrlRemoto = leerEnv("VITE_SUPABASE_URL");
const supabaseAnonKey = leerEnv("VITE_SUPABASE_ANON_KEY");

if (!supabaseUrlRemoto || !supabaseAnonKey) {
  throw new Error(
    "Faltan VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY en el archivo .env",
  );
}

const urlRemoto: string = supabaseUrlRemoto;
const anonKey: string = supabaseAnonKey;

const enNavegadorDeDesarrollo =
  typeof window !== "undefined" && Boolean(import.meta.env?.DEV);
const supabaseUrl = enNavegadorDeDesarrollo
  ? `${window.location.origin}/sb`
  : urlRemoto;

/** Tope para no dejar una consulta colgada. PostgREST ya reintenta los 503. */
const TIMEOUT_FETCH_MS = 20_000;

function urlDe(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

async function fetchUnaVez(
  input: RequestInfo | URL,
  init?: RequestInit,
  timeoutMs = TIMEOUT_FETCH_MS,
): Promise<Response> {
  if (init?.signal?.aborted) {
    throw new DOMException("La carga se canceló.", "AbortError");
  }
  const ctrl = new AbortController();
  const externo = init?.signal;
  const alAbortarExterno = () => {
    ctrl.abort(externo?.reason ?? new DOMException("La carga se canceló.", "AbortError"));
  };
  externo?.addEventListener("abort", alAbortarExterno, { once: true });
  const timer = setTimeout(() => {
    // AbortError: PostgREST no vuelve a lanzar la misma consulta tres veces.
    ctrl.abort(new DOMException("Supabase no respondió a tiempo.", "AbortError"));
  }, timeoutMs);
  try {
    return await fetch(input, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
    externo?.removeEventListener("abort", alAbortarExterno);
  }
}

/**
 * Una sola ida a Supabase. Reintentar aquí duplicaba los reintentos de
 * PostgREST y cada pantalla esperaba varios viajes seguidos.
 * Solo el inicio de sesión se reintenta una vez si se corta la red.
 */
async function fetchConTimeout(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const esAuth = urlDe(input).includes("/auth/v1/");
  const timeoutMs = esAuth ? 25_000 : TIMEOUT_FETCH_MS;
  try {
    return await fetchUnaVez(input, init, timeoutMs);
  } catch (e) {
    if (!esAuth || init?.signal?.aborted) throw e;
    if (e instanceof DOMException && e.message.includes("no respondió")) throw e;
    return fetchUnaVez(input, init, timeoutMs);
  }
}

/** Mensaje legible cuando Cloudflare/Supabase responden 5xx o cortan la conexión. */
export function mensajeErrorSupabase(error: unknown, accion = "completar la operación"): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : String(error ?? "");
  if (/520|521|522|523|524|502|503|504|Cloudflare|upstream|Failed to fetch|AbortError|TimeoutError|aborted|no respondió/i.test(raw)) {
    return `Supabase no respondió a tiempo (${accion}). Espera unos segundos y vuelve a intentar.`;
  }
  return raw || `No se pudo ${accion}.`;
}

export const supabase = createClient(supabaseUrl, anonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: "pkce",
  },
  global: {
    fetch: fetchConTimeout,
  },
});

/** Calienta la conexión a Auth (útil tras reinicios o redes lentas). */
export function calentarSupabase(): void {
  if (typeof window === "undefined") return;
  void fetchConTimeout(`${supabaseUrl}/auth/v1/health`, {
    headers: { apikey: anonKey },
  }).catch(() => undefined);
}