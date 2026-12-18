import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../../services/supabase";
import { withTimeout } from "../../lib/withTimeout";
import { cerrarSesion, obtenerPerfilUsuario } from "./authService";
import { type Permiso, type RolPortal, type UsuarioPortal, puede } from "./roles";

interface AuthContextValue {
  session: Session | null;
  perfil: UsuarioPortal | null;
  cargando: boolean;
  errorPerfil: string | null;
  rol: RolPortal | null;
  puede: (permiso: Permiso) => boolean;
  esAdmin: boolean;
  recargarPerfil: () => Promise<void>;
  salir: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const TIMEOUT_SESION_MS = 8_000;
const TIMEOUT_PERFIL_MS = 10_000;

function esFalloPasajero(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  return /schema cache|PGRST002|503|Failed to fetch|NetworkError|AbortError|aborted|ECONNRESET|fetch failed|no respondió/i.test(
    msg,
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [perfil, setPerfil] = useState<UsuarioPortal | null>(null);
  const [cargando, setCargando] = useState(true);
  const [errorPerfil, setErrorPerfil] = useState<string | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const perfilRef = useRef<UsuarioPortal | null>(null);
  const inicioListo = useRef(false);

  const aplicarSesion = useCallback((nueva: Session | null) => {
    const actual = sessionRef.current;
    // Solo actualizar React si cambia el usuario (no el access_token).
    // Renovar JWT no debe re-renderizar toda la app ni desmontar formularios.
    if (actual?.user.id === nueva?.user.id) {
      sessionRef.current = nueva ?? actual;
      return;
    }
    sessionRef.current = nueva;
    setSession(nueva);
  }, []);

  const cargarPerfil = useCallback(async (userId: string) => {
    let ultimo: Error | null = null;
    for (let intento = 0; intento < 2; intento += 1) {
      try {
        const datos = await obtenerPerfilUsuario(userId);
        if (datos) {
          perfilRef.current = datos;
          setPerfil(datos);
          setErrorPerfil(null);
          return;
        }
        // Sin perfil en BD: no borrar el que ya teníamos (evita desmontar formularios).
        if (perfilRef.current?.id === userId) {
          setErrorPerfil(
            "No se pudo confirmar tu perfil. Sigue trabajando; si persiste, recarga más tarde.",
          );
          return;
        }
        perfilRef.current = null;
        setPerfil(null);
        setErrorPerfil(
          "Tu usuario no tiene perfil en el portal. Pide al administrador que te asigne un rol.",
        );
        return;
      } catch (e) {
        ultimo = e instanceof Error ? e : new Error(String(e));
        if (!esFalloPasajero(ultimo) || intento === 1) break;
        setErrorPerfil("La base de datos se está recuperando. Entrando de nuevo…");
        await new Promise((r) => setTimeout(r, 800));
      }
    }

    if (perfilRef.current?.id === userId) {
      setErrorPerfil("Conexión inestable al verificar perfil. Tu sesión sigue activa.");
      return;
    }
    perfilRef.current = null;
    setPerfil(null);
    setErrorPerfil(
      esFalloPasajero(ultimo)
        ? "Supabase está recuperando la base de datos. El portal vuelve a intentar solo."
        : "No se pudo cargar tu perfil: " + (ultimo?.message ?? "error desconocido"),
    );
  }, []);

  const recargarPerfil = useCallback(async () => {
    const id = sessionRef.current?.user.id;
    if (!id) return;
    await cargarPerfil(id);
  }, [cargarPerfil]);

  useEffect(() => {
    let activo = true;

    // Si no hay sesión guardada, no bloqueamos la UI esperando a Auth remoto.
    const haySesionLocal =
      typeof window !== "undefined" &&
      Object.keys(window.localStorage).some((k) => k.startsWith("sb-") && k.endsWith("-auth-token"));

    if (!haySesionLocal) {
      inicioListo.current = true;
      setCargando(false);
    }

    const soltarPantalla = () => {
      if (!activo || inicioListo.current) return;
      inicioListo.current = true;
      setCargando(false);
      if (!perfilRef.current) {
        setErrorPerfil(
          (prev) =>
            prev ??
            "Supabase está lento o recuperándose. Puedes reintentar o volver a iniciar sesión.",
        );
      }
    };
    const tope = window.setTimeout(soltarPantalla, 12_000);

    void withTimeout(supabase.auth.getSession(), TIMEOUT_SESION_MS, "Sesión no respondió a tiempo")
      .then(({ data }) => {
        if (!activo) return;
        sessionRef.current = data.session;
        setSession(data.session);
        if (data.session?.user.id) {
          const userId = data.session.user.id;
          window.setTimeout(() => {
            void withTimeout(
              cargarPerfil(userId),
              TIMEOUT_PERFIL_MS,
              "Perfil no respondió a tiempo",
            )
              .catch(() => {
                if (!perfilRef.current) {
                  setErrorPerfil(
                    "Supabase está lento o recuperándose. Puedes reintentar o volver a iniciar sesión.",
                  );
                }
              })
              .finally(() => {
              if (activo) {
                inicioListo.current = true;
                setCargando(false);
              }
            });
          }, 0);
        } else {
          inicioListo.current = true;
          setCargando(false);
        }
      })
      .catch(() => {
        soltarPantalla();
      });

    const { data: listener } = supabase.auth.onAuthStateChange((event, nuevaSession) => {
      if (event === "SIGNED_OUT") {
        sessionRef.current = null;
        perfilRef.current = null;
        setSession(null);
        setPerfil(null);
        setErrorPerfil(null);
        setCargando(false);
        return;
      }

      // Renovar el JWT no debe re-renderizar formularios abiertos.
      if (event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
        if (nuevaSession) {
          sessionRef.current = nuevaSession;
          if (!perfilRef.current) {
            const userId = nuevaSession.user.id;
            window.setTimeout(() => {
              void cargarPerfil(userId);
            }, 0);
          }
        }
        return;
      }

      // Si getSession se agotó, esta es la única vía para recuperar la sesión
      // que ya está en el navegador. Ignorarla deja el login en blanco.
      if (event === "INITIAL_SESSION") {
        if (nuevaSession?.user.id && sessionRef.current?.user.id !== nuevaSession.user.id) {
          sessionRef.current = nuevaSession;
          setSession(nuevaSession);
          if (!perfilRef.current) {
            const userId = nuevaSession.user.id;
            window.setTimeout(() => {
              void cargarPerfil(userId).finally(() => {
                if (activo) {
                  inicioListo.current = true;
                  setCargando(false);
                }
              });
            }, 0);
            return;
          }
        } else if (nuevaSession) {
          sessionRef.current = nuevaSession;
        }
        if (activo) {
          inicioListo.current = true;
          setCargando(false);
        }
        return;
      }

      if (!nuevaSession?.user.id) {
        if (sessionRef.current) return;
        sessionRef.current = null;
        setSession(null);
        setPerfil(null);
        setErrorPerfil(null);
        setCargando(false);
        return;
      }

      const mismoUsuario = nuevaSession.user.id === sessionRef.current?.user.id;
      aplicarSesion(nuevaSession);

      if (mismoUsuario && perfilRef.current) return;

      const userId = nuevaSession.user.id;
      if (!inicioListo.current) {
        setCargando(true);
        window.setTimeout(() => {
          void cargarPerfil(userId).finally(() => {
            if (activo) {
              inicioListo.current = true;
              setCargando(false);
            }
          });
        }, 0);
        return;
      }

      window.setTimeout(() => {
        void cargarPerfil(userId);
      }, 0);
    });

    return () => {
      activo = false;
      window.clearTimeout(tope);
      listener.subscription.unsubscribe();
    };
  }, [aplicarSesion, cargarPerfil]);

  const salir = useCallback(async () => {
    try {
      await cerrarSesion();
    } catch {
      // Si falla el servidor, igual limpiamos la sesión local en pantalla.
    } finally {
      sessionRef.current = null;
      perfilRef.current = null;
      setSession(null);
      setPerfil(null);
      setErrorPerfil(null);
      setCargando(false);
    }
  }, []);

  const rol = perfil?.rol ?? null;

  const valor = useMemo<AuthContextValue>(
    () => ({
      session,
      perfil,
      cargando,
      errorPerfil,
      rol,
      puede: (permiso: Permiso) => puede(rol, permiso),
      esAdmin: rol === "admin",
      recargarPerfil,
      salir,
    }),
    [session, perfil, cargando, errorPerfil, rol, recargarPerfil, salir],
  );

  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth debe usarse dentro de AuthProvider");
  }
  return ctx;
}
