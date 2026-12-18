import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import AvisoSetupAuth from "../../components/setup/AvisoSetupAuth";
import BrandLogo from "../../components/BrandLogo";
import { useAuth } from "./AuthContext";
import { existeTablaUsuarios, iniciarSesion } from "./authService";
import {
  borrarCredencialesRecordadas,
  guardarCredencialesRecordadas,
  leerCredencialesRecordadas,
} from "./credencialesRecordadas";
import { rutaInicioParaRol, type RolPortal } from "./roles";
import { etiquetaCargo } from "./cargosArea";
import "./auth.css";

/** Destino tras abrir el perfil. La raíz entra a Principal; una ruta concreta se respeta. */
function destinoSeguro(
  rol: RolPortal | null | undefined,
  area: string | null | undefined,
  desde: string | null | undefined,
): string {
  const inicio = rutaInicioParaRol(rol, area);
  if (rol === "solicitante") return inicio;
  if (!desde || desde === "/" || desde === "/login" || desde.startsWith("/login")) return inicio;
  return desde;
}

function etiquetaPerfil(perfil: { nombre: string; usuario: string; email: string }): string {
  return perfil.nombre || perfil.usuario || perfil.email;
}

function LoginPage() {
  const navigate = useNavigate();
  const ubicacion = useLocation();
  const { session, perfil, cargando, salir } = useAuth();
  const [usuario, setUsuario] = useState("");
  const [password, setPassword] = useState("");
  const [mostrarClave, setMostrarClave] = useState(false);
  const [recordar, setRecordar] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [cerrandoSesion, setCerrandoSesion] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [faltaRls, setFaltaRls] = useState<boolean | null>(null);
  const [pendienteEntrada, setPendienteEntrada] = useState(false);

  useEffect(() => {
    // No bloquear el login: solo avisar si la tabla aún no existe.
    const ctrl = window.setTimeout(() => {
      void existeTablaUsuarios()
        .then((ok) => setFaltaRls(!ok))
        .catch(() => setFaltaRls(false));
    }, 0);
    return () => window.clearTimeout(ctrl);
  }, []);

  useEffect(() => {
    const guardadas = leerCredencialesRecordadas();
    if (guardadas) {
      setUsuario(guardadas.usuario);
      setPassword(guardadas.password);
      setRecordar(true);
    }
  }, []);

  const destinoExplicito =
    (ubicacion.state as { desde?: string } | null)?.desde &&
    (ubicacion.state as { desde?: string }).desde !== "/login"
      ? (ubicacion.state as { desde: string }).desde
      : null;

  const destino = destinoSeguro(perfil?.rol, perfil?.area, destinoExplicito);

  useEffect(() => {
    if (!pendienteEntrada || cargando || !session || !perfil) return;
    setPendienteEntrada(false);
    navigate(destinoSeguro(perfil.rol, perfil.area, destinoExplicito), { replace: true });
  }, [pendienteEntrada, cargando, session, perfil, destinoExplicito, navigate]);

  async function manejarCerrarSesion() {
    setError(null);
    setCerrandoSesion(true);
    try {
      await salir();
    } finally {
      setCerrandoSesion(false);
    }
  }

  async function manejarEnvio(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      const login = usuario.trim();
      await iniciarSesion(login, password);
      if (recordar) {
        guardarCredencialesRecordadas(login, password);
      } else {
        borrarCredencialesRecordadas();
      }
      setPendienteEntrada(true);
    } catch (e) {
      setError("No se pudo iniciar sesión: " + (e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  const sesionActiva = !cargando && session && perfil;

  return (
    <div className={faltaRls ? "auth-login auth-login--con-aviso" : "auth-login"}>
      <div className="auth-login__tarjeta">
        <header className="auth-login__marca">
          <BrandLogo className="auth-login__logo" width={240} height={76} />
          <p className="auth-login__marca-texto">Empresa de Producción Industrial</p>
        </header>

        <div className="auth-login__cuerpo">
          <p className="auth-login__subtitulo">Inicia sesión con tu usuario o correo</p>

          {sesionActiva && (
            <div className="auth-login__sesion-activa">
              <p>
                Ya hay una sesión abierta como <strong>{etiquetaPerfil(perfil)}</strong> (
                {etiquetaCargo(perfil.rol, perfil.area)}).
              </p>
              <div className="auth-login__sesion-acciones">
                <button
                  type="button"
                  className="btn btn--primario auth-login__btn"
                  onClick={() => navigate(destino, { replace: true })}
                >
                  Continuar con esta cuenta
                </button>
                <button
                  type="button"
                  className="btn auth-login__btn"
                  disabled={cerrandoSesion}
                  onClick={() => void manejarCerrarSesion()}
                >
                  {cerrandoSesion ? "Cerrando..." : "Cerrar sesión y usar otra cuenta"}
                </button>
              </div>
              <p className="auth-login__nota-compartido">
                En el mismo navegador solo puede haber una cuenta a la vez. Para que otra persona
                entre, cierra sesión o usa otro navegador o ventana privada.
              </p>
            </div>
          )}

          {!sesionActiva && (
            <form className="auth-login__form" onSubmit={(e) => void manejarEnvio(e)}>
              <label>
                Usuario o correo
                <input
                  type="text"
                  required
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="next"
                  placeholder="ej. jperez o tu correo"
                  value={usuario}
                  onChange={(e) => setUsuario(e.target.value)}
                />
              </label>
              <label>
                Contraseña
                <div className="auth-login__clave-fila">
                  <input
                    type={mostrarClave ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    enterKeyHint="go"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="auth-login__ver-clave"
                    onClick={() => setMostrarClave((v) => !v)}
                    aria-label={mostrarClave ? "Ocultar contraseña" : "Mostrar contraseña"}
                    title={mostrarClave ? "Ocultar contraseña" : "Mostrar contraseña"}
                  >
                    {mostrarClave ? "Ocultar" : "Ver"}
                  </button>
                </div>
              </label>
              <label className="auth-login__recordar">
                <input
                  type="checkbox"
                  checked={recordar}
                  onChange={(e) => setRecordar(e.target.checked)}
                />
                Recordar usuario/correo y contraseña en este equipo
              </label>
              {error && <p className="auth-login__error">{error}</p>}
              <button type="submit" className="btn btn--primario auth-login__btn" disabled={enviando}>
                {enviando ? "Entrando..." : "Iniciar sesión"}
              </button>
              <p className="auth-login__enlace">
                <Link to="/registro">Crear mi perfil</Link>
              </p>
            </form>
          )}

        </div>
      </div>

      {faltaRls && (
        <div className="auth-login__aviso-rls">
          <AvisoSetupAuth />
        </div>
      )}
    </div>
  );
}

export default LoginPage;
