import { supabase } from "../../services/supabase";
import { formularioMtre045Vacio } from "../formatos/mtre045Types";
import type { PreventivoInput, RegistroPreventivo } from "./types";

const TABLA = "preventivo";

function numeroReporteOrden(registro: RegistroPreventivo): number {
  const texto = registro.datos.numeroReporte ?? registro.datos.mtre045?.numeroReporte ?? "";
  const n = Number.parseInt(texto, 10);
  return Number.isFinite(n) ? n : 0;
}

/** Más recientes primero: fecha ↓, número de reporte ↓, creado_en ↓. */
export function ordenarRegistrosPreventivo(
  registros: RegistroPreventivo[],
): RegistroPreventivo[] {
  return [...registros].sort((a, b) => {
    const porFecha = b.fecha.localeCompare(a.fecha);
    if (porFecha !== 0) return porFecha;
    const porNumero = numeroReporteOrden(b) - numeroReporteOrden(a);
    if (porNumero !== 0) return porNumero;
    return (b.creado_en ?? "").localeCompare(a.creado_en ?? "");
  });
}

/**
 * La lista no trae las firmas (PNG). Esas imágenes pesan mucho y hacían
 * que la pantalla se quedara en “no respondió”. El registro completo se
 * pide al abrir, imprimir o guardar uno.
 */
const SELECT_LISTA = [
  "id",
  "hoja_id",
  "personal_id",
  "area",
  "fecha",
  "descripcion",
  "adjunto_url",
  "creado_en",
  "equipo:datos->>equipo",
  "codigo:datos->>codigo",
  "marca:datos->>marca",
  "serial:datos->>serial",
  "numeroReporte:datos->>numeroReporte",
  "fechaProgramada:datos->>fechaProgramada",
  "soporteFisico:datos->>soporteFisico",
  "personalNombres:datos->personalNombres",
  "personalNombre:datos->>personalNombre",
  "personalIds:datos->personalIds",
  "personalId:datos->>personalId",
  "estadoAprobacion:datos->>estadoAprobacion",
  "enviadoAprobacionEn:datos->>enviadoAprobacionEn",
  "aprobadoPorId:datos->>aprobadoPorId",
  "aprobadoPorNombre:datos->>aprobadoPorNombre",
  "aprobadoEn:datos->>aprobadoEn",
  "rechazadoPorId:datos->>rechazadoPorId",
  "rechazadoPorNombre:datos->>rechazadoPorNombre",
  "rechazadoEn:datos->>rechazadoEn",
  "motivoRechazo:datos->>motivoRechazo",
  "mtNumero:datos->mtre045->>numeroReporte",
  "mtFecha:datos->mtre045->>fecha",
  "mtEquipo:datos->mtre045->>equipo",
  "mtCodigo:datos->mtre045->>codigo",
  "mtMarca:datos->mtre045->>marca",
  "mtSerie:datos->mtre045->>serie",
  "mtArea:datos->mtre045->>area",
  "mtActividad:datos->mtre045->>actividadRealizada",
  "mtCambio:datos->mtre045->>cambioRepuestos",
  "mtVerif:datos->mtre045->>verificacionEquipoPm",
  "mtActCorr:datos->mtre045->>actividadCorrectivo",
  "mtCambioCorr:datos->mtre045->>cambioRepuestosCorrectivo",
  "mtVerifCorr:datos->mtre045->>verificacionCorrectivo",
  "mtDetIns:datos->mtre045->>detalleInspeccionVisual",
  "mtIns:datos->mtre045->>inspeccionVisual",
  "mtDetPru:datos->mtre045->>detallePruebasFuncionamiento",
  "mtPru:datos->mtre045->>pruebasFuncionamiento",
  "mtNo:datos->mtre045->>noAprobo",
  "mtRespMant:datos->mtre045->>responsableMantenimiento",
  "mtRespVer:datos->mtre045->>responsableVerificacion",
  "mtPrevId:datos->mtre045->>preventivoId",
].join(",");

function texto(valor: unknown): string | undefined {
  if (typeof valor !== "string") return undefined;
  const limpio = valor.trim();
  return limpio.length > 0 ? limpio : undefined;
}

function listaTexto(valor: unknown): string[] | undefined {
  if (Array.isArray(valor)) {
    const items = valor.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
    return items.length > 0 ? items : undefined;
  }
  if (typeof valor === "string" && valor.trim().startsWith("[")) {
    try {
      return listaTexto(JSON.parse(valor) as unknown);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function registroDesdeLista(fila: Record<string, unknown>): RegistroPreventivo {
  const hayFormato = [
    fila.mtNumero,
    fila.mtEquipo,
    fila.mtActividad,
    fila.mtPrevId,
    fila.mtRespMant,
  ].some((valor) => texto(valor));
  const estado = texto(fila.estadoAprobacion);
  return {
    id: String(fila.id),
    hoja_id: typeof fila.hoja_id === "string" ? fila.hoja_id : null,
    personal_id: typeof fila.personal_id === "string" ? fila.personal_id : null,
    area: texto(fila.area) ?? "",
    fecha: texto(fila.fecha) ?? "",
    descripcion: texto(fila.descripcion) ?? null,
    adjunto_url: texto(fila.adjunto_url) ?? null,
    creado_en: texto(fila.creado_en) ?? "",
    datos: {
      equipo: texto(fila.equipo),
      codigo: texto(fila.codigo),
      marca: texto(fila.marca),
      serial: texto(fila.serial),
      soporteFisico: texto(fila.soporteFisico),
      numeroReporte: texto(fila.numeroReporte),
      fechaProgramada: texto(fila.fechaProgramada),
      personalNombres: listaTexto(fila.personalNombres),
      personalNombre: texto(fila.personalNombre),
      personalIds: listaTexto(fila.personalIds),
      personalId: texto(fila.personalId),
      estadoAprobacion:
        estado === "pendiente_aprobacion" || estado === "aprobado" || estado === "rechazado"
          ? estado
          : undefined,
      enviadoAprobacionEn: texto(fila.enviadoAprobacionEn),
      aprobadoPorId: texto(fila.aprobadoPorId),
      aprobadoPorNombre: texto(fila.aprobadoPorNombre),
      aprobadoEn: texto(fila.aprobadoEn),
      rechazadoPorId: texto(fila.rechazadoPorId),
      rechazadoPorNombre: texto(fila.rechazadoPorNombre),
      rechazadoEn: texto(fila.rechazadoEn),
      motivoRechazo: texto(fila.motivoRechazo),
      mtre045: hayFormato
        ? {
            ...formularioMtre045Vacio(),
            numeroReporte: texto(fila.mtNumero) ?? "",
            fecha: texto(fila.mtFecha) ?? "",
            equipo: texto(fila.mtEquipo) ?? "",
            codigo: texto(fila.mtCodigo) ?? "",
            marca: texto(fila.mtMarca) ?? "",
            serie: texto(fila.mtSerie) ?? "",
            area: texto(fila.mtArea) ?? "",
            actividadRealizada: texto(fila.mtActividad) ?? "",
            cambioRepuestos: texto(fila.mtCambio) ?? "",
            verificacionEquipoPm: texto(fila.mtVerif) ?? "",
            actividadCorrectivo: texto(fila.mtActCorr) ?? "",
            cambioRepuestosCorrectivo: texto(fila.mtCambioCorr) ?? "",
            verificacionCorrectivo: texto(fila.mtVerifCorr) ?? "",
            detalleInspeccionVisual: texto(fila.mtDetIns) ?? "",
            inspeccionVisual: (texto(fila.mtIns) as "A" | "NA" | undefined) ?? "",
            detallePruebasFuncionamiento: texto(fila.mtDetPru) ?? "",
            pruebasFuncionamiento: (texto(fila.mtPru) as "A" | "NA" | undefined) ?? "",
            noAprobo: texto(fila.mtNo) ?? "",
            responsableMantenimiento: texto(fila.mtRespMant) ?? "",
            responsableVerificacion: texto(fila.mtRespVer) ?? "",
            preventivoId: texto(fila.mtPrevId),
          }
        : undefined,
    },
  };
}

export async function listarPreventivo(): Promise<RegistroPreventivo[]> {
  const { data, error } = await supabase
    .from(TABLA)
    .select(SELECT_LISTA)
    .order("fecha", { ascending: false })
    .order("creado_en", { ascending: false });
  if (error) throw new Error(error.message);
  return ordenarRegistrosPreventivo(
    ((data ?? []) as unknown as Record<string, unknown>[]).map(registroDesdeLista),
  );
}

/** Solo id, área y estado de firma. El número del menú no necesita el formato. */
export async function listarEstadoAprobacionPreventivo(): Promise<
  { id: string; area: string; estado: string }[]
> {
  const { data, error } = await supabase
    .from(TABLA)
    .select("id,area,estado:datos->>estadoAprobacion");
  if (error) throw new Error(error.message);
  return (data ?? []) as { id: string; area: string; estado: string }[];
}

export async function obtenerPreventivo(id: string): Promise<RegistroPreventivo | null> {
  const { data, error } = await supabase.from(TABLA).select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as RegistroPreventivo | null) ?? null;
}

export async function crearPreventivo(input: PreventivoInput): Promise<RegistroPreventivo> {
  const { personal_id, ...resto } = input;
  const payload: Record<string, unknown> = { ...resto, adjunto_url: null };
  if (personal_id) payload.personal_id = personal_id;

  let { data, error } = await supabase.from(TABLA).insert(payload).select().single();
  if (error && personal_id && /personal_id|personal/i.test(error.message)) {
    ({ data, error } = await supabase
      .from(TABLA)
      .insert({ ...resto, adjunto_url: null })
      .select()
      .single());
  }
  if (error) throw new Error(error.message);
  return data as RegistroPreventivo;
}

export async function actualizarPreventivo(
  id: string,
  cambios: Partial<PreventivoInput>,
): Promise<RegistroPreventivo> {
  const { data, error } = await supabase
    .from(TABLA)
    .update(cambios)
    .eq("id", id)
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as RegistroPreventivo;
}

export async function eliminarPreventivo(id: string): Promise<void> {
  const { error } = await supabase.from(TABLA).delete().eq("id", id);
  if (error) throw new Error(error.message);
}

type FirmaAprobacion = {
  usuarioId: string;
  nombre: string;
  /** PNG data URL de la firma manuscrita. */
  imagenFirma: string;
};

/** Verificación del líder en el MT-RE-045 al aprobar. */
export type VerificacionAprobacionPm = {
  detalleInspeccionVisual: string;
  inspeccionVisual: "A" | "NA";
  detallePruebasFuncionamiento: string;
  pruebasFuncionamiento: "A" | "NA";
  noAprobo: string;
  /** Nombre que queda bajo la firma de verificación en el MT-RE-045. */
  nombreFirmante: string;
};

/** Envía / reenvía el PM al líder (pendiente de firma). */
export function datosEnviarAprobacion(
  datos: RegistroPreventivo["datos"],
): RegistroPreventivo["datos"] {
  const ahora = new Date().toISOString();
  const mtre045 = datos.mtre045
    ? {
        ...datos.mtre045,
        // Conserva firma del operador; limpia la del líder al reenviar.
        firmaVerificacion: undefined,
      }
    : datos.mtre045;
  return {
    ...datos,
    mtre045,
    estadoAprobacion: "pendiente_aprobacion",
    enviadoAprobacionEn: ahora,
    motivoRechazo: undefined,
    rechazadoPorId: undefined,
    rechazadoPorNombre: undefined,
    rechazadoEn: undefined,
    aprobadoPorId: undefined,
    aprobadoPorNombre: undefined,
    aprobadoEn: undefined,
    firmaAprobacion: undefined,
  };
}

export async function aprobarPreventivo(
  registro: RegistroPreventivo,
  firma: FirmaAprobacion,
  verificacion: VerificacionAprobacionPm,
): Promise<RegistroPreventivo> {
  const ahora = new Date().toISOString();
  const completo = (await obtenerPreventivo(registro.id)) ?? registro;
  const baseMtre = completo.datos.mtre045;
  const mtre045 = baseMtre
    ? {
        ...baseMtre,
        detalleInspeccionVisual: verificacion.detalleInspeccionVisual.trim(),
        inspeccionVisual: verificacion.inspeccionVisual,
        detallePruebasFuncionamiento: verificacion.detallePruebasFuncionamiento.trim(),
        pruebasFuncionamiento: verificacion.pruebasFuncionamiento,
        noAprobo: verificacion.noAprobo.trim(),
        responsableVerificacion: verificacion.nombreFirmante.trim() || firma.nombre,
        firmaVerificacion: firma.imagenFirma,
      }
    : {
        ...formularioMtre045Vacio(),
        preventivoId: registro.id,
        numeroReporte: registro.datos.numeroReporte ?? "",
        fecha: registro.fecha,
        equipo: registro.datos.equipo ?? "",
        codigo: registro.datos.codigo ?? "",
        marca: registro.datos.marca ?? "",
        serie: registro.datos.serial ?? "",
        area: registro.area,
        actividadRealizada: registro.descripcion ?? "",
        detalleInspeccionVisual: verificacion.detalleInspeccionVisual.trim(),
        inspeccionVisual: verificacion.inspeccionVisual,
        detallePruebasFuncionamiento: verificacion.detallePruebasFuncionamiento.trim(),
        pruebasFuncionamiento: verificacion.pruebasFuncionamiento,
        noAprobo: verificacion.noAprobo.trim(),
        responsableVerificacion: verificacion.nombreFirmante.trim() || firma.nombre,
        firmaVerificacion: firma.imagenFirma,
      };
  return actualizarPreventivo(registro.id, {
    datos: {
      ...completo.datos,
      mtre045,
      estadoAprobacion: "aprobado",
      aprobadoPorId: registro.datos.aprobadoPorId || firma.usuarioId,
      aprobadoPorNombre: registro.datos.aprobadoPorNombre || firma.nombre,
      aprobadoEn: registro.datos.aprobadoEn || ahora,
      firmaAprobacion: firma.imagenFirma,
      motivoRechazo: undefined,
      rechazadoPorId: undefined,
      rechazadoPorNombre: undefined,
      rechazadoEn: undefined,
    },
  });
}

export async function rechazarPreventivo(
  registro: RegistroPreventivo,
  firma: FirmaAprobacion,
  motivo: string,
): Promise<RegistroPreventivo> {
  const ahora = new Date().toISOString();
  const completo = (await obtenerPreventivo(registro.id)) ?? registro;
  return actualizarPreventivo(registro.id, {
    datos: {
      ...completo.datos,
      estadoAprobacion: "rechazado",
      rechazadoPorId: firma.usuarioId,
      rechazadoPorNombre: firma.nombre,
      rechazadoEn: ahora,
      motivoRechazo: motivo.trim(),
      aprobadoPorId: undefined,
      aprobadoPorNombre: undefined,
      aprobadoEn: undefined,
    },
  });
}
