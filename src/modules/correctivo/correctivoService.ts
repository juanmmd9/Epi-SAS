import { supabase } from "../../services/supabase";
import type { CorrectivoInput, RegistroCorrectivo } from "./types";

const TABLA = "correctivo";

/** Más recientes primero: número de solicitud ↓, fecha ↓, creado_en ↓. */
export function ordenarRegistrosCorrectivo(
  registros: RegistroCorrectivo[],
): RegistroCorrectivo[] {
  return [...registros].sort((a, b) => {
    const porNumero = (b.datos.numeroSolicitud || 0) - (a.datos.numeroSolicitud || 0);
    if (porNumero !== 0) return porNumero;
    const porFecha = b.fecha.localeCompare(a.fecha);
    if (porFecha !== 0) return porFecha;
    return (b.creado_en ?? "").localeCompare(a.creado_en ?? "");
  });
}

export async function listarCorrectivo(): Promise<RegistroCorrectivo[]> {
  const { data, error } = await supabase
    .from(TABLA)
    .select("*")
    .order("fecha", { ascending: false })
    .order("creado_en", { ascending: false });
  if (error) throw new Error(error.message);
  return ordenarRegistrosCorrectivo((data ?? []) as RegistroCorrectivo[]);
}

/** Solo las solicitudes que el operario tiene asignadas (el inicio las pide seguido). */
export async function listarCorrectivoPorIds(ids: string[]): Promise<RegistroCorrectivo[]> {
  const unicos = [...new Set(ids.filter(Boolean))];
  if (unicos.length === 0) return [];
  const acumulado: RegistroCorrectivo[] = [];
  for (let i = 0; i < unicos.length; i += 80) {
    const lote = unicos.slice(i, i + 80);
    const { data, error } = await supabase.from(TABLA).select("*").in("id", lote);
    if (error) throw new Error(error.message);
    acumulado.push(...((data ?? []) as RegistroCorrectivo[]));
  }
  return ordenarRegistrosCorrectivo(acumulado);
}

/** Id, área y si sigue abierta. Sirve para el número del menú, sin bajar el texto. */
export async function listarCorrectivoAbiertosResumen(): Promise<{ id: string; area: string }[]> {
  const { data, error } = await supabase
    .from(TABLA)
    .select("id,area,fechaCierre:datos->>fechaCierre");
  if (error) throw new Error(error.message);
  return ((data ?? []) as { id: string; area: string; fechaCierre: string | null }[])
    .filter((fila) => !String(fila.fechaCierre ?? "").trim())
    .map((fila) => ({ id: fila.id, area: fila.area }));
}

/** Ids de todas las solicitudes, para no volver a avisar las que ya existen. */
export async function listarIdsCorrectivo(): Promise<string[]> {
  const { data, error } = await supabase.from(TABLA).select("id");
  if (error) throw new Error(error.message);
  return ((data ?? []) as { id: string }[]).map((fila) => fila.id);
}

/**
 * Las últimas solicitudes, solo con los campos del aviso.
 * El sondeo de respaldo no vuelve a bajar descripciones ni soluciones.
 */
export async function listarCorrectivoRecientesParaAlerta(
  limite = 40,
): Promise<RegistroCorrectivo[]> {
  const { data, error } = await supabase
    .from(TABLA)
    .select(
      "id,personal_id,area,fecha,creado_en,fechaCierre:datos->>fechaCierre,maquina:datos->>maquinaEquipoLocacion,solicitante:datos->>nombreSolicitante,numero:datos->>numeroSolicitud",
    )
    .order("creado_en", { ascending: false })
    .limit(limite);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((fila) => ({
    id: String(fila.id),
    personal_id: (fila.personal_id as string | null) ?? null,
    area: String(fila.area ?? ""),
    fecha: String(fila.fecha ?? ""),
    creado_en: String(fila.creado_en ?? ""),
    datos: {
      fechaCierre: String(fila.fechaCierre ?? ""),
      maquinaEquipoLocacion: String(fila.maquina ?? ""),
      nombreSolicitante: String(fila.solicitante ?? ""),
      numeroSolicitud: Number(fila.numero) || 0,
    } as RegistroCorrectivo["datos"],
  }));
}

export async function crearCorrectivo(input: CorrectivoInput): Promise<RegistroCorrectivo> {
  const { personal_id, ...resto } = input;
  const payload: Record<string, unknown> = { ...resto };
  if (personal_id) payload.personal_id = personal_id;

  let { data, error } = await supabase.from(TABLA).insert(payload).select().single();
  if (error && personal_id && /personal_id|personal/i.test(error.message)) {
    ({ data, error } = await supabase.from(TABLA).insert(resto).select().single());
  }
  if (error) throw new Error(error.message);
  return data as RegistroCorrectivo;
}

export async function actualizarCorrectivo(
  id: string,
  input: CorrectivoInput,
): Promise<RegistroCorrectivo> {
  const { personal_id, ...resto } = input;
  const payload: Record<string, unknown> = { ...resto };
  if (personal_id) payload.personal_id = personal_id;

  let { data, error } = await supabase.from(TABLA).update(payload).eq("id", id).select().single();
  if (error && personal_id && /personal_id|personal/i.test(error.message)) {
    ({ data, error } = await supabase.from(TABLA).update(resto).eq("id", id).select().single());
  }
  if (error) throw new Error(error.message);
  return data as RegistroCorrectivo;
}

export async function eliminarCorrectivo(id: string): Promise<void> {
  const { error } = await supabase.from(TABLA).delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export async function obtenerCorrectivo(id: string): Promise<RegistroCorrectivo | null> {
  const { data, error } = await supabase.from(TABLA).select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as RegistroCorrectivo | null) ?? null;
}

/** Fusiona campos en datos jsonb sin tocar el resto del registro. */
export async function actualizarDatosCorrectivo(
  id: string,
  patch: Partial<RegistroCorrectivo["datos"]>,
): Promise<RegistroCorrectivo> {
  const actual = await obtenerCorrectivo(id);
  if (!actual) throw new Error("Solicitud no encontrada.");
  const datos = { ...actual.datos, ...patch };
  const { data, error } = await supabase
    .from(TABLA)
    .update({ datos })
    .eq("id", id)
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as RegistroCorrectivo;
}

function minutosDesdeMedianoche(hora: string | undefined): number | null {
  if (!hora || !/^\d{2}:\d{2}/.test(hora)) return null;
  const [h, m] = hora.split(":").map(Number);
  return h * 60 + m;
}

export function calcularTiempoRespuesta(horaInicio?: string, horaFin?: string): string {
  const inicio = minutosDesdeMedianoche(horaInicio);
  const fin = minutosDesdeMedianoche(horaFin);
  if (inicio === null || fin === null) return "";
  let diferencia = fin - inicio;
  if (diferencia < 0) diferencia += 24 * 60;
  const horas = Math.floor(diferencia / 60);
  const mins = diferencia % 60;
  if (horas === 0) return `${mins} min`;
  return `${horas} h ${mins} min`;
}

export function siguienteNumeroSolicitud(registros: RegistroCorrectivo[]): number {
  const maximo = registros.reduce(
    (max, r) => Math.max(max, r.datos.numeroSolicitud || 0),
    0,
  );
  return maximo + 1;
}

const COLUMNAS_CSV: { clave: keyof import("./types").CorrectivoDatos | "area" | "fecha"; titulo: string }[] = [
  { clave: "numeroSolicitud", titulo: "No. solicitud" },
  { clave: "fecha", titulo: "Fecha solicitud" },
  { clave: "horaSolicitud", titulo: "Hora solicitud" },
  { clave: "nombreSolicitante", titulo: "Solicitante" },
  { clave: "horaRespuesta", titulo: "Hora respuesta" },
  { clave: "tiempoRespuesta", titulo: "Tiempo respuesta" },
  { clave: "horaInicioSolicitud", titulo: "Hora inicio" },
  { clave: "horaFinSolicitud", titulo: "Hora fin" },
  { clave: "area", titulo: "Proceso/Area" },
  { clave: "maquinaEquipoLocacion", titulo: "Maquina/Equipo/Locacion" },
  { clave: "codigoMaquina", titulo: "Codigo" },
  { clave: "estadoMaquina", titulo: "Estado maquina" },
  { clave: "tiposSolicitud", titulo: "Tipo solicitud" },
  { clave: "descripcionSolicitud", titulo: "Descripcion" },
  { clave: "solucionSolicitud", titulo: "Solucion" },
  { clave: "fechaCierre", titulo: "Fecha cierre" },
  { clave: "horaCierre", titulo: "Hora cierre" },
  { clave: "quienRevisa", titulo: "Quien revisa" },
];

export function exportarCsv(registros: RegistroCorrectivo[]): void {
  function celda(valor: unknown): string {
    const texto = Array.isArray(valor) ? valor.join(" / ") : String(valor ?? "");
    return '"' + texto.replaceAll('"', '""') + '"';
  }

  const encabezado = COLUMNAS_CSV.map((c) => celda(c.titulo)).join(";");
  const filas = registros.map((registro) =>
    COLUMNAS_CSV.map((columna) => {
      if (columna.clave === "area") return celda(registro.area);
      if (columna.clave === "fecha") return celda(registro.fecha);
      return celda(registro.datos[columna.clave]);
    }).join(";"),
  );

  const contenido = "\uFEFF" + [encabezado, ...filas].join("\r\n");
  const blob = new Blob([contenido], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = `correctivo_${new Date().toISOString().slice(0, 10)}.csv`;
  enlace.click();
  URL.revokeObjectURL(url);
}
