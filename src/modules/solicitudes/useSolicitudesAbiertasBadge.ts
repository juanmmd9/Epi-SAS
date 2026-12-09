import { useCallback, useEffect, useRef } from "react";
import { coincideArea } from "../../lib/areas";
import { invalidarConsulta, useConsultaCompartida } from "../../lib/consultaCompartida";
import { quitarCanalRealtime, suscribirPostgresChanges } from "../../lib/supabaseRealtime";
import { useAuth } from "../auth/AuthContext";
import { listarCorrectivoAbiertosResumen } from "../correctivo/correctivoService";
import {
  existeTablaAsignacionesCorrectivo,
  listarAsignacionesCorrectivo,
  listarAsignacionesPorPersonal,
  mapaAsignacionesPorCorrectivo,
} from "./asignacionCorrectivoService";

const INTERVALO_MS = 120_000;
const CANAL_BADGE = "solicitudes-abiertas-badge";

/**
 * Badge de solicitudes.
 * Admin/consulta: abiertas. Operador: mías + libres de su área (bandeja).
 */
export function useSolicitudesAbiertasBadge(): number {
  const { perfil, puede } = useAuth();
  const rol = perfil?.rol;
  const habilitado = Boolean(
    rol &&
      (rol === "admin" || rol === "operador" || rol === "consulta") &&
      puede("ver.solicitudes"),
  );
  const clave = `sol-abiertas:${rol ?? ""}:${perfil?.personal_id ?? ""}:${perfil?.area ?? ""}`;

  const refrescar = useCallback(async () => {
    const lista = await listarCorrectivoAbiertosResumen();
    const abiertas = lista;

    if (rol === "operador" && perfil?.personal_id) {
        const hayTabla = await existeTablaAsignacionesCorrectivo().catch(() => false);
        if (!hayTabla) return 0;
        const [mias, todas] = await Promise.all([
          listarAsignacionesPorPersonal(perfil.personal_id),
          listarAsignacionesCorrectivo(),
        ]);
        const idsMias = new Set(mias.map((a) => a.correctivo_id));
        const mapa = mapaAsignacionesPorCorrectivo(todas);
        const areaOp = perfil.area;
        let n = 0;
        for (const r of abiertas) {
          if (idsMias.has(r.id)) {
            n += 1;
            continue;
          }
          const libre = !(mapa.get(r.id)?.length);
          if (libre && areaOp && coincideArea(r.area, areaOp)) n += 1;
        }
        return n;
      }

      return abiertas.length;
  }, [rol, perfil?.personal_id, perfil?.area]);

  const cantidad = useConsultaCompartida(clave, INTERVALO_MS, refrescar, 0, habilitado);

  const claveRef = useRef(clave);
  claveRef.current = clave;

  useEffect(() => {
    if (!habilitado) return;
    const canal = suscribirPostgresChanges(CANAL_BADGE, [
      {
        filter: { event: "*", schema: "public", table: "correctivo" },
        handler: () => invalidarConsulta(claveRef.current),
      },
      {
        filter: { event: "*", schema: "public", table: "correctivo_asignaciones" },
        handler: () => invalidarConsulta(claveRef.current),
      },
    ]);
    return () => quitarCanalRealtime(canal);
  }, [habilitado]);

  return cantidad;
}
