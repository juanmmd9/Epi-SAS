import { useCallback, useEffect, useRef } from "react";
import { invalidarConsulta, useConsultaCompartida } from "../../lib/consultaCompartida";
import { quitarCanalRealtime, suscribirPostgresChanges } from "../../lib/supabaseRealtime";
import { useAuth } from "../auth/AuthContext";
import { contarMisPmPendientes } from "./pmAsignadosService";

const INTERVALO_MS = 180_000;

/** Badge en Inicio: PM asignados pendientes del operario vinculado. */
export function usePmAsignadosBadge(): number {
  const { perfil } = useAuth();
  const personalId = perfil?.personal_id;
  const habilitado = Boolean(
    personalId && (perfil?.rol === "operador" || perfil?.rol === "admin"),
  );
  const clave = `pm-asignados:${personalId ?? ""}`;

  const refrescar = useCallback(async () => {
    if (!personalId) return 0;
    return contarMisPmPendientes(personalId);
  }, [personalId]);

  const cantidad = useConsultaCompartida(clave, INTERVALO_MS, refrescar, 0, habilitado);
  const claveRef = useRef(clave);
  claveRef.current = clave;

  useEffect(() => {
    if (!habilitado || !personalId) return;
    const canal = suscribirPostgresChanges(`pm-asignados-badge-${personalId}`, [
      {
        filter: { event: "*", schema: "public", table: "preventivo_asignaciones" },
        handler: (payload) => {
          const fila = (payload.new ?? payload.old) as { personal_id?: string } | null;
          if (fila?.personal_id === personalId) invalidarConsulta(claveRef.current);
        },
      },
      {
        filter: { event: "*", schema: "public", table: "preventivo" },
        handler: () => invalidarConsulta(claveRef.current),
      },
    ]);
    return () => quitarCanalRealtime(canal);
  }, [habilitado, personalId]);

  return cantidad;
}
