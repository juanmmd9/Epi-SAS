import type { ClientRequest, RequestOptions } from "node:http";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import https from "node:https";

type AgenteConCola = https.Agent & {
  addRequest: (req: ClientRequest, options: RequestOptions) => void;
};

const agenteHttp1 = new https.Agent({
  // Reutiliza la conexión mientras se cargan varias pantallas seguidas.
  // Si el socket queda quieto, se cierra: el NAT de la red lo mata y
  // la siguiente petición se quedaba colgada.
  keepAlive: true,
  keepAliveMsecs: 1_000,
  maxSockets: 24,
  maxFreeSockets: 6,
  ALPNProtocols: ["http/1.1"],
});

const agenteConCola = agenteHttp1 as AgenteConCola;
const agregar = agenteConCola.addRequest.bind(agenteConCola);
agenteConCola.addRequest = (req, options) => {
  req.on("socket", (socket) => {
    socket.setTimeout(0);
  });
  agregar(req, options);
};

agenteHttp1.on("free", (socket) => {
  const marcado = socket as import("node:net").Socket & { __cierraOcioso?: boolean };
  if (!marcado.__cierraOcioso) {
    marcado.__cierraOcioso = true;
    marcado.on("timeout", () => marcado.destroy());
  }
  marcado.setTimeout(8_000);
});

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const supabaseUrl = env.VITE_SUPABASE_URL;

  return {
    // Capacitor (APK) necesita rutas relativas; en GitHub Pages la app vive en /Epi-SAS/; local/Vercel usan /.
    base:
      process.env.CAPACITOR === "true"
        ? "./"
        : process.env.GITHUB_PAGES === "true"
          ? "/Epi-SAS/"
          : "/",
    plugins: [react()],
    server: {
      host: true,
      port: 5500,
      allowedHosts: true,
      // En esta red HTTP/2 hacia Supabase no contesta. El navegador habla con
      // el host local y aquí se reenvía por HTTP/1.1.
      proxy: supabaseUrl
        ? {
            "/sb": {
              target: supabaseUrl,
              changeOrigin: true,
              secure: true,
              ws: true,
              agent: agenteHttp1,
              timeout: 25_000,
              proxyTimeout: 25_000,
              rewrite: (path) => path.replace(/^\/sb/, ""),
            },
          }
        : undefined,
    },
  };
});
