import { useCallback, useEffect, useRef } from "react";
import { invalidarConsulta, useConsultaCompartida } from "../../lib/consultaCompartida";
import { quitarCanalRealtime, suscribirPostgresChanges } from "../../lib/supabaseRealtime";
import { useAuth } from "../auth/AuthContext";
import { listarPermisosPendientes } from "./permisosService";

const INTERVALO_MS = 120_000;
const CLAVE = "permisos-pendientes";
const CANAL_BADGE = "permisos-pendientes-badge";

/**
 * Cuenta permisos en estado «solicitado» para el badge del admin que aprueba.
 */
export function usePermisosPendientesBadge(): number {
  const { puede } = useAuth();
  const habilitado = puede("aprobar.permisos");

  const refrescar = useCallback(async () => {
    const lista = await listarPermisosPendientes();
    return lista.length;
  }, []);

  const cantidad = useConsultaCompartida(CLAVE, INTERVALO_MS, refrescar, 0, habilitado);
  const claveRef = useRef(CLAVE);

  useEffect(() => {
    if (!habilitado) return;
    const canal = suscribirPostgresChanges(CANAL_BADGE, [
      {
        filter: { event: "*", schema: "public", table: "permisos_personal" },
        handler: () => invalidarConsulta(claveRef.current),
      },
    ]);
    return () => quitarCanalRealtime(canal);
  }, [habilitado]);

  return cantidad;
}
