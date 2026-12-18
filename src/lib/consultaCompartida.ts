import { useEffect, useRef, useState } from "react";

/**
 * Varias pantallas (menú lateral y menú de abajo) piden el mismo número.
 * Una sola consulta y un solo temporizador, para no bajar la base dos veces.
 */
type Entrada = {
  valor: unknown;
  oyentes: Set<(valor: unknown) => void>;
  timer: number | null;
  cargando: boolean;
  otra: boolean;
  cargar: () => Promise<unknown>;
  lanzar: () => void;
};

const entradas = new Map<string, Entrada>();

function asegurar(clave: string, intervaloMs: number, inicial: unknown): Entrada {
  const previa = entradas.get(clave);
  if (previa) return previa;

  const entrada: Entrada = {
    valor: inicial,
    oyentes: new Set(),
    timer: null,
    cargando: false,
    otra: false,
    cargar: async () => inicial,
    lanzar: () => undefined,
  };

  const correr = () => {
    if (document.visibilityState === "hidden") return;
    if (entrada.cargando) {
      entrada.otra = true;
      return;
    }
    entrada.cargando = true;
    void entrada
      .cargar()
      .then((valor) => {
        entrada.valor = valor;
        for (const oir of entrada.oyentes) oir(valor);
      })
      .catch(() => undefined)
      .finally(() => {
        entrada.cargando = false;
        if (entrada.otra) {
          entrada.otra = false;
          correr();
        }
      });
  };

  entrada.lanzar = correr;
  entrada.timer = window.setInterval(correr, intervaloMs);
  document.addEventListener("visibilitychange", correr);
  entradas.set(clave, entrada);
  return entrada;
}

function soltar(clave: string, oir: (valor: unknown) => void) {
  const entrada = entradas.get(clave);
  if (!entrada) return;
  entrada.oyentes.delete(oir);
  if (entrada.oyentes.size > 0) return;
  if (entrada.timer != null) window.clearInterval(entrada.timer);
  document.removeEventListener("visibilitychange", entrada.lanzar);
  entradas.delete(clave);
}

export function invalidarConsulta(clave: string) {
  entradas.get(clave)?.lanzar();
}

export function useConsultaCompartida<T>(
  clave: string,
  intervaloMs: number,
  cargar: () => Promise<T>,
  inicial: T,
  activo: boolean,
): T {
  const [valor, setValor] = useState<T>(inicial);
  const cargarRef = useRef(cargar);
  cargarRef.current = cargar;

  useEffect(() => {
    if (!activo) {
      setValor(inicial);
      return;
    }
    const entrada = asegurar(clave, intervaloMs, inicial);
    entrada.cargar = () => cargarRef.current();
    const oir = (siguiente: unknown) => setValor(siguiente as T);
    const esPrimero = entrada.oyentes.size === 0;
    entrada.oyentes.add(oir);
    setValor(entrada.valor as T);
    if (esPrimero) entrada.lanzar();
    return () => soltar(clave, oir);
  }, [activo, clave, inicial, intervaloMs]);

  useEffect(() => {
    const entrada = entradas.get(clave);
    if (entrada) entrada.cargar = () => cargarRef.current();
  });

  return valor;
}
