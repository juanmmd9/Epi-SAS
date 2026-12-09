import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { coincideArea } from "../../lib/areas";
import { mensajeErrorSupabase } from "../../services/supabase";
import { areaUsuario } from "../../lib/usuarioArea";
import { useAuth } from "../auth/AuthContext";
import type { VerificacionAn } from "../formatos/mtre045Types";
import {
  ETIQUETAS_ESTADO_APROBACION_PM,
  esPendienteAprobacionPm,
  estadoAprobacionPm,
} from "./aprobacionPm";
import FirmaPad from "./FirmaPad";
import {
  aprobarPreventivo,
  actualizarPreventivo,
  listarPreventivo,
  obtenerPreventivo,
  ordenarRegistrosPreventivo,
  rechazarPreventivo,
} from "./preventivoService";
import { datosRehaceFormato, mtre045ParaImprimir } from "../formatos/mtre045DesdePreventivo";
import { numeroReporteDeRegistro } from "./numeroReportePm";
import type { RegistroPreventivo } from "./types";
import "./preventivo.css";

type ResultadoAn = Exclude<VerificacionAn, "">;

function nombresTecnicos(registro: RegistroPreventivo): string {
  const nombres = registro.datos.personalNombres;
  if (Array.isArray(nombres) && nombres.length > 0) return nombres.join(", ");
  return registro.datos.personalNombre || "—";
}

function AprobacionPmPage() {
  const { puede, perfil, rol } = useAuth();
  const navigate = useNavigate();
  const [registros, setRegistros] = useState<RegistroPreventivo[]>([]);
  const [cargando, setCargando] = useState(true);
  const [procesandoId, setProcesandoId] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [motivoRechazo, setMotivoRechazo] = useState<Record<string, string>>({});
  const [registroParaFirmar, setRegistroParaFirmar] = useState<RegistroPreventivo | null>(null);
  const [imagenFirma, setImagenFirma] = useState<string | null>(null);
  const [detalleInspeccionVisual, setDetalleInspeccionVisual] = useState("");
  const [inspeccionVisual, setInspeccionVisual] = useState<ResultadoAn | "">("");
  const [detallePruebasFuncionamiento, setDetallePruebasFuncionamiento] = useState("");
  const [pruebasFuncionamiento, setPruebasFuncionamiento] = useState<ResultadoAn | "">("");
  const [noAprobo, setNoAprobo] = useState("");
  const [nombreFirmante, setNombreFirmante] = useState("");

  const areaLider = areaUsuario(perfil);
  const esAdmin = rol === "admin";

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    let ultimo: unknown = null;
    for (let intento = 0; intento < 2; intento += 1) {
      try {
        const lista = await listarPreventivo();
        setRegistros(ordenarRegistrosPreventivo(lista));
        setCargando(false);
        for (const registro of lista) {
          if (!datosRehaceFormato(registro)) continue;
          try {
            const completo = await obtenerPreventivo(registro.id);
            if (!completo) continue;
            const datos = datosRehaceFormato(completo);
            if (!datos) continue;
            const actualizado = await actualizarPreventivo(completo.id, { datos });
            setRegistros((prev) =>
              ordenarRegistrosPreventivo(prev.map((r) => (r.id === actualizado.id ? actualizado : r))),
            );
          } catch {
            // El arreglo de un formato viejo no debe bloquear la lista.
          }
        }
        return;
      } catch (e) {
        ultimo = e;
        if (intento < 1) {
          await new Promise((r) => setTimeout(r, 600));
        }
      }
    }
    setError(mensajeErrorSupabase(ultimo, "cargar los PM"));
    setCargando(false);
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const puedeAprobar = puede("aprobar.preventivo");

  const pendientes = useMemo(() => {
    return registros.filter((r) => {
      if (!esPendienteAprobacionPm(r)) return false;
      if (esAdmin) return true;
      if (!areaLider) return false;
      return coincideArea(r.area, areaLider);
    });
  }, [registros, esAdmin, areaLider]);

  const recientes = useMemo(() => {
    return registros
      .filter((r) => {
        const estado = estadoAprobacionPm(r);
        if (estado === "pendiente_aprobacion") return false;
        if (!r.datos.estadoAprobacion && !r.datos.mtre045) return false;
        if (esAdmin) return true;
        if (!areaLider) return false;
        return coincideArea(r.area, areaLider);
      })
      .slice(0, 30);
  }, [registros, esAdmin, areaLider]);

  if (!puedeAprobar) {
    return <Navigate to="/solicitudes" replace />;
  }

  function firmaActual(imagenFirmaPng: string) {
    return {
      usuarioId: perfil!.id,
      nombre: perfil!.nombre || perfil!.usuario || perfil!.email,
      imagenFirma: imagenFirmaPng,
    };
  }

  function resetVerificacion() {
    setDetalleInspeccionVisual("");
    setInspeccionVisual("");
    setDetallePruebasFuncionamiento("");
    setPruebasFuncionamiento("");
    setNoAprobo("");
    setNombreFirmante("");
  }

  function abrirPanelFirma(registro: RegistroPreventivo) {
    setError(null);
    setMensaje(null);
    setImagenFirma(null);
    const mtre = registro.datos.mtre045;
    setDetalleInspeccionVisual(mtre?.detalleInspeccionVisual ?? "");
    setInspeccionVisual(
      mtre?.inspeccionVisual === "A" || mtre?.inspeccionVisual === "NA"
        ? mtre.inspeccionVisual
        : "",
    );
    setDetallePruebasFuncionamiento(mtre?.detallePruebasFuncionamiento ?? "");
    setPruebasFuncionamiento(
      mtre?.pruebasFuncionamiento === "A" || mtre?.pruebasFuncionamiento === "NA"
        ? mtre.pruebasFuncionamiento
        : "",
    );
    setNoAprobo(mtre?.noAprobo ?? "");
    const guardado = (mtre?.responsableVerificacion ?? "").trim();
    const esElArea = Boolean(guardado) && coincideArea(guardado, registro.area);
    setNombreFirmante(
      !guardado || esElArea ? perfil?.nombre || perfil?.usuario || "" : guardado,
    );
    setRegistroParaFirmar(registro);
  }

  function cerrarPanelFirma() {
    if (procesandoId) return;
    setRegistroParaFirmar(null);
    setImagenFirma(null);
    setError(null);
    resetVerificacion();
  }

  async function confirmarFirmaYAprobar() {
    if (!registroParaFirmar) return;
    if (!detalleInspeccionVisual.trim()) {
      setError("Escriba qué inspección visual le hizo a la máquina antes de firmar.");
      return;
    }
    if (inspeccionVisual !== "A" && inspeccionVisual !== "NA") {
      setError("Marque A (aprobado) o NA (no aprobado) en inspección visual.");
      return;
    }
    if (pruebasFuncionamiento !== "A" && pruebasFuncionamiento !== "NA") {
      setError("Marque A o NA en pruebas de funcionamiento.");
      return;
    }
    if (
      (inspeccionVisual === "NA" || pruebasFuncionamiento === "NA") &&
      !noAprobo.trim()
    ) {
      setError("Si marca NA, indique en «No aprobó» el detalle.");
      return;
    }
    if (!nombreFirmante.trim()) {
      setError("Escriba el nombre de quien firma la verificación.");
      return;
    }
    if (!imagenFirma) {
      setError("Firme en el recuadro (dedo o imagen) antes de confirmar.");
      return;
    }
    setProcesandoId(registroParaFirmar.id);
    setError(null);
    setMensaje(null);
    try {
      const actualizado = await aprobarPreventivo(
        registroParaFirmar,
        firmaActual(imagenFirma),
        {
          detalleInspeccionVisual: detalleInspeccionVisual.trim(),
          inspeccionVisual,
          detallePruebasFuncionamiento: detallePruebasFuncionamiento.trim(),
          pruebasFuncionamiento,
          noAprobo: noAprobo.trim(),
          nombreFirmante: nombreFirmante.trim(),
        },
      );
      setRegistros((prev) =>
        ordenarRegistrosPreventivo(prev.map((r) => (r.id === actualizado.id ? actualizado : r))),
      );
      setMensaje(
        `PM de ${registroParaFirmar.datos.equipo || "máquina"} aprobado con firma. El cronograma ya lo cuenta como cumplido. Usa «Imprimir MT-RE-045» en Decisiones recientes.`,
      );
      setRegistroParaFirmar(null);
      setImagenFirma(null);
      resetVerificacion();
    } catch (e) {
      setError("No se pudo aprobar: " + (e as Error).message);
    } finally {
      setProcesandoId(null);
    }
  }

  async function manejarRechazar(registro: RegistroPreventivo) {
    const motivo = (motivoRechazo[registro.id] ?? "").trim();
    if (!motivo) {
      setError("Indica el motivo del rechazo para que mantenimiento pueda corregir.");
      return;
    }
    setProcesandoId(registro.id);
    setError(null);
    setMensaje(null);
    try {
      const actualizado = await rechazarPreventivo(
        registro,
        {
          usuarioId: perfil!.id,
          nombre: perfil!.nombre || perfil!.usuario || perfil!.email,
          imagenFirma: "",
        },
        motivo,
      );
      setRegistros((prev) =>
        ordenarRegistrosPreventivo(prev.map((r) => (r.id === actualizado.id ? actualizado : r))),
      );
      setMensaje("PM rechazado. Mantenimiento debe corregirlo y reenviarlo.");
      setMotivoRechazo((prev) => {
        const siguiente = { ...prev };
        delete siguiente[registro.id];
        return siguiente;
      });
    } catch (e) {
      setError("No se pudo rechazar: " + (e as Error).message);
    } finally {
      setProcesandoId(null);
    }
  }

  async function abrirFormato(registro: RegistroPreventivo) {
    const completo = (await obtenerPreventivo(registro.id).catch(() => null)) ?? registro;
    registro = completo;
    const datos = mtre045ParaImprimir(registro);
    if (!datos) {
      setError("Este registro aún no tiene el formato MT-RE-045 generado.");
      return;
    }
    const previo = registro.datos.mtre045;
    if (
      previo &&
      (previo.responsableVerificacion !== datos.responsableVerificacion ||
        previo.firmaVerificacion !== datos.firmaVerificacion ||
        previo.numeroReporte !== datos.numeroReporte)
    ) {
      void actualizarPreventivo(registro.id, {
        datos: { ...registro.datos, mtre045: datos },
      })
        .then((actualizado) => {
          setRegistros((prev) =>
            ordenarRegistrosPreventivo(prev.map((r) => (r.id === actualizado.id ? actualizado : r))),
          );
        })
        .catch(() => undefined);
    }
    navigate("/preventivo/aprobaciones/imprimir", {
      state: {
        mtre045Datos: datos,
        soloImprimir: true,
        volverA: "/preventivo/aprobaciones",
      },
    });
  }

  const ocupadoFirma = Boolean(registroParaFirmar && procesandoId === registroParaFirmar.id);
  const muestraNoAprobo = inspeccionVisual === "NA" || pruebasFuncionamiento === "NA";

  return (
    <section className="preventivo">
      <h1>Aprobación de mantenimiento preventivo</h1>
      <p className="preventivo__descripcion">
        Revisa el formato <strong>MT-RE-045</strong>, escribe la inspección visual, marca A/NA,
        fírmalo o recházalo con motivo. Solo al aprobar se marca la cita del cronograma como
        cumplida.
        {areaLider && !esAdmin ? (
          <>
            {" "}
            Tu área: <strong>{areaLider}</strong>.
          </>
        ) : null}
        {" · "}
        <Link to="/preventivo">Ver registros PM</Link>
      </p>

      {!esAdmin && !areaLider && (
        <p className="preventivo__mensaje preventivo__mensaje--error">
          Tu usuario líder no tiene área asignada. Pide al administrador que te asigne el área en
          Usuarios portal.
        </p>
      )}

      {mensaje && <p className="preventivo__mensaje preventivo__mensaje--ok">{mensaje}</p>}
      {error && !registroParaFirmar && (
        <p className="preventivo__mensaje preventivo__mensaje--error">{error}</p>
      )}

      <h2 className="preventivo__subtitulo">
        Pendientes de firma{" "}
        <span className="preventivo__chip preventivo__chip--pendiente">{pendientes.length}</span>
      </h2>

      {cargando && <p>Cargando...</p>}
      {!cargando && pendientes.length === 0 && (
        <p className="preventivo__vacio">No hay PM pendientes de aprobación.</p>
      )}

      {pendientes.length > 0 && (
        <div className="preventivo__tabla-contenedor">
          <table className="preventivo__tabla">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Nº</th>
                <th>Área</th>
                <th>Máquina</th>
                <th>Técnicos</th>
                <th>Actividad</th>
                <th>Decisión</th>
              </tr>
            </thead>
            <tbody>
              {pendientes.map((registro) => {
                const ocupado = procesandoId === registro.id;
                return (
                  <tr key={registro.id} className="preventivo__fila--pendiente">
                    <td>{registro.fecha}</td>
                    <td>{registro.datos.numeroReporte || "—"}</td>
                    <td>{registro.area}</td>
                    <td>
                      {registro.datos.equipo || "—"}
                      {registro.datos.codigo ? ` (${registro.datos.codigo})` : ""}
                    </td>
                    <td>{nombresTecnicos(registro)}</td>
                    <td>{registro.descripcion || "—"}</td>
                    <td className="preventivo__acciones preventivo__acciones--aprobacion">
                      <button
                        type="button"
                        className="btn"
                        disabled={ocupado}
                        onClick={() => abrirFormato(registro)}
                      >
                        Ver MT-RE-045
                      </button>
                      <button
                        type="button"
                        className="btn btn--primario"
                        disabled={ocupado}
                        onClick={() => abrirPanelFirma(registro)}
                      >
                        Aprobar / Firmar
                      </button>
                      <label className="preventivo__motivo-rechazo">
                        Motivo rechazo
                        <input
                          value={motivoRechazo[registro.id] ?? ""}
                          onChange={(e) =>
                            setMotivoRechazo((prev) => ({
                              ...prev,
                              [registro.id]: e.target.value,
                            }))
                          }
                          placeholder="Ej. Falta detalle de actividad"
                          disabled={ocupado}
                        />
                      </label>
                      <button
                        type="button"
                        className="btn btn--peligro"
                        disabled={ocupado}
                        onClick={() => void manejarRechazar(registro)}
                      >
                        Rechazar
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <h2 className="preventivo__subtitulo">Decisiones recientes</h2>
      {!cargando && recientes.length === 0 && (
        <p className="preventivo__vacio">Aún no hay aprobaciones o rechazos registrados.</p>
      )}
      {recientes.length > 0 && (
        <div className="preventivo__tabla-contenedor">
          <table className="preventivo__tabla">
            <thead>
              <tr>
                <th>Fecha PM</th>
                <th>Nº</th>
                <th>Área</th>
                <th>Máquina</th>
                <th>Estado</th>
                <th>Firma / decisión</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {recientes.map((registro) => {
                const estado = estadoAprobacionPm(registro);
                const firmaGuardada =
                  registro.datos.firmaAprobacion || registro.datos.mtre045?.firmaVerificacion;
                const firmaImg =
                  typeof firmaGuardada === "string" && firmaGuardada.startsWith("data:")
                    ? firmaGuardada
                    : null;
                const yaTieneFirma = Boolean(firmaImg || registro.datos.aprobadoEn);
                return (
                  <tr key={registro.id}>
                    <td>{registro.fecha}</td>
                    <td>{numeroReporteDeRegistro(registro) || registro.datos.numeroReporte || "—"}</td>
                    <td>{registro.area}</td>
                    <td>{registro.datos.equipo || "—"}</td>
                    <td>
                      <span className={`preventivo__chip preventivo__chip--${estado}`}>
                        {ETIQUETAS_ESTADO_APROBACION_PM[estado]}
                      </span>
                      {estado === "rechazado" && registro.datos.motivoRechazo ? (
                        <small className="preventivo__motivo-texto">
                          {registro.datos.motivoRechazo}
                        </small>
                      ) : null}
                    </td>
                    <td>
                      {estado === "aprobado" ? (
                        <div className="preventivo__firma-resumen">
                          {firmaImg ? (
                            <img
                              src={firmaImg}
                              alt="Firma del líder"
                              className="preventivo__firma-miniatura"
                            />
                          ) : null}
                          <span>
                            {registro.datos.aprobadoPorNombre || "—"} ·{" "}
                            {(registro.datos.aprobadoEn ?? "").slice(0, 10)}
                          </span>
                        </div>
                      ) : (
                        `${registro.datos.rechazadoPorNombre || "—"} · ${(registro.datos.rechazadoEn ?? "").slice(0, 10)}`
                      )}
                    </td>
                    <td className="preventivo__acciones">
                      {estado === "aprobado" && !yaTieneFirma ? (
                        <button
                          type="button"
                          className="btn btn--primario"
                          onClick={() => abrirPanelFirma(registro)}
                        >
                          Cargar firma
                        </button>
                      ) : null}
                      {estado === "aprobado" ? (
                        <button
                          type="button"
                          className="btn btn--primario"
                          onClick={() => abrirFormato(registro)}
                          title="Abrir e imprimir el MT-RE-045 firmado"
                        >
                          Imprimir MT-RE-045
                        </button>
                      ) : registro.datos.mtre045 ? (
                        <button
                          type="button"
                          className="btn"
                          onClick={() => abrirFormato(registro)}
                        >
                          Ver MT-RE-045
                        </button>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {registroParaFirmar && (
        <div
          className="firma-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="firma-modal-titulo"
        >
          <button
            type="button"
            className="firma-modal__fondo"
            aria-label="Cerrar"
            onClick={cerrarPanelFirma}
          />
          <div className="firma-modal__panel firma-modal__panel--ancho">
            <h2 id="firma-modal-titulo">Firmar aprobación</h2>
            <p className="firma-modal__detalle">
              <strong>{registroParaFirmar.datos.equipo || "Máquina"}</strong>
              {" · "}
              {registroParaFirmar.area}
              {" · "}
              {registroParaFirmar.fecha}
              {registroParaFirmar.datos.numeroReporte
                ? ` · Nº ${registroParaFirmar.datos.numeroReporte}`
                : ""}
            </p>

            {error && (
              <p className="firma-modal__error" role="alert">
                {error}
              </p>
            )}

            <div className="firma-modal__verificacion">
              <label className="firma-modal__campo">
                Inspección visual — describa qué revisó en la máquina *
                <textarea
                  rows={3}
                  value={detalleInspeccionVisual}
                  onChange={(e) => {
                    setDetalleInspeccionVisual(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Ej. Revisé fugas, tornillería, niveles de aceite, estado de correas..."
                  disabled={ocupadoFirma}
                  aria-invalid={Boolean(error && !detalleInspeccionVisual.trim())}
                />
              </label>
              <fieldset className="firma-modal__an" disabled={ocupadoFirma}>
                <legend>Resultado inspección visual *</legend>
                <label>
                  <input
                    type="radio"
                    name="inspeccion-visual"
                    checked={inspeccionVisual === "A"}
                    onChange={() => {
                      setInspeccionVisual("A");
                      if (error) setError(null);
                    }}
                  />
                  A — Aprobado
                </label>
                <label>
                  <input
                    type="radio"
                    name="inspeccion-visual"
                    checked={inspeccionVisual === "NA"}
                    onChange={() => {
                      setInspeccionVisual("NA");
                      if (error) setError(null);
                    }}
                  />
                  NA — No aprobado
                </label>
              </fieldset>

              <label className="firma-modal__campo">
                Pruebas de funcionamiento — describa las pruebas realizadas
                <textarea
                  rows={2}
                  value={detallePruebasFuncionamiento}
                  onChange={(e) => {
                    setDetallePruebasFuncionamiento(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Ej. Encendido, ciclo en vacío, ruidos, temperaturas..."
                  disabled={ocupadoFirma}
                />
              </label>
              <fieldset className="firma-modal__an" disabled={ocupadoFirma}>
                <legend>Resultado pruebas de funcionamiento *</legend>
                <label>
                  <input
                    type="radio"
                    name="pruebas-funcionamiento"
                    checked={pruebasFuncionamiento === "A"}
                    onChange={() => {
                      setPruebasFuncionamiento("A");
                      if (error) setError(null);
                    }}
                  />
                  A — Aprobado
                </label>
                <label>
                  <input
                    type="radio"
                    name="pruebas-funcionamiento"
                    checked={pruebasFuncionamiento === "NA"}
                    onChange={() => {
                      setPruebasFuncionamiento("NA");
                      if (error) setError(null);
                    }}
                  />
                  NA — No aprobado
                </label>
              </fieldset>

              {muestraNoAprobo ? (
                <label className="firma-modal__campo">
                  No aprobó (detalle) *
                  <input
                    value={noAprobo}
                    onChange={(e) => {
                      setNoAprobo(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Qué no cumplió o qué falta corregir"
                    disabled={ocupadoFirma}
                  />
                </label>
              ) : null}
            </div>

            <p className="firma-modal__ayuda">
              Luego dibuje su firma con el dedo o cargue una imagen del PC. Quedará en el MT-RE-045
              como responsable de verificación.
            </p>
            <FirmaPad
              reinicioClave={registroParaFirmar.id}
              onChange={(img) => {
                setImagenFirma(img);
                if (error) setError(null);
              }}
            />
            <label className="firma-modal__campo">
              Nombre de quien firma *
              <input
                value={nombreFirmante}
                onChange={(e) => {
                  setNombreFirmante(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Ej. Juan Guillermo Alvarez"
                disabled={ocupadoFirma}
                autoComplete="name"
              />
              <span className="firma-modal__ayuda-inline">
                Queda bajo la firma de verificación del MT-RE-045, en lugar del área.
              </span>
            </label>
            <div className="firma-modal__acciones">
              <button
                type="button"
                className="btn"
                disabled={ocupadoFirma}
                onClick={cerrarPanelFirma}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn--primario"
                disabled={ocupadoFirma || !imagenFirma}
                onClick={() => void confirmarFirmaYAprobar()}
              >
                {ocupadoFirma ? "Guardando..." : "Confirmar firma y aprobar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default AprobacionPmPage;
