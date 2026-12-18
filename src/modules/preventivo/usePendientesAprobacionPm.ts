import { useCallback, useEffect, useRef } from "react";
import { coincideArea } from "../../lib/areas";
import { invalidarConsulta, useConsultaCompartida } from "../../lib/consultaCompartida";
import { quitarCanalRealtime, suscribirPostgresChanges } from "../../lib/supabaseRealtime";
import { areaUsuario } from "../../lib/usuarioArea";
import { useAuth } from "../auth/AuthContext";
import { listarEstadoAprobacionPreventivo } from "../preventivo/preventivoService";

const INTERVALO_MS = 120_000;
const CANAL_BADGE = "pm-aprobacion-badge";

/**
 * Cuenta PM pendientes de firma del líder (área del usuario, o todos si es admin).
 */
export function usePendientesAprobacionPm(): number {
  const { puede, perfil, rol } = useAuth();
  const habilitado = puede("aprobar.preventivo");
  const areaLider = areaUsuario(perfil);
  const esAdmin = rol === "admin";
  const clave = `pm-pendientes:${esAdmin ? "admin" : areaLider ?? ""}`;

  const refrescar = useCallback(async () => {
    const lista = await listarEstadoAprobacionPreventivo();
    return lista.filter((r) => {
      if (r.estado !== "pendiente_aprobacion") return false;
      if (esAdmin) return true;
      if (!areaLider) return false;
      return coincideArea(r.area, areaLider);
    }).length;
  }, [esAdmin, areaLider]);

  const cantidad = useConsultaCompartida(clave, INTERVALO_MS, refrescar, 0, habilitado);
  const claveRef = useRef(clave);
  claveRef.current = clave;

  useEffect(() => {
    if (!habilitado) return;
    const canal = suscribirPostgresChanges(CANAL_BADGE, [
      {
        filter: { event: "*", schema: "public", table: "preventivo" },
        handler: () => invalidarConsulta(claveRef.current),
      },
    ]);
    return () => quitarCanalRealtime(canal);
  }, [habilitado]);

  return cantidad;
}
