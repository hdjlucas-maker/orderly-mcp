import manifest from "./artes-manifest.json";

export interface Arte {
  id: string;
  dia: string;
  tema: "escuro" | "claro";
  etiqueta: string;
  frase: string;
  arquivo: string;
}

const DIAS = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"] as const;
const ARTES = manifest as Arte[];

/** Data de hoje no fuso de São Paulo, como dias desde 1970-01-01. */
function diaLocal(agora: Date): { diasDesdeEpoch: number; diaSemana: number } {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(agora); // AAAA-MM-DD
  const meiaNoite = Date.parse(`${partes}T00:00:00Z`);
  const diasDesdeEpoch = Math.floor(meiaNoite / 86_400_000);
  const diaSemana = new Date(meiaNoite).getUTCDay();
  return { diasDesdeEpoch, diaSemana };
}

/**
 * Escolhe a arte do dia.
 * Cada dia da semana tem 3 frases x 2 fundos. A semana alterna o fundo e,
 * a cada 2 semanas, troca a frase: o ciclo completo leva 6 semanas.
 */
export function escolherArte(origem: string, dia?: string, agora = new Date()) {
  const { diasDesdeEpoch, diaSemana } = diaLocal(agora);
  const diaAlvo = (dia ?? DIAS[diaSemana]).toLowerCase().replace("ç", "c").replace("á", "a");
  if (!DIAS.includes(diaAlvo as (typeof DIAS)[number])) {
    throw new Error(`Dia inválido: ${dia}. Use: ${DIAS.join(", ")}.`);
  }
  const semana = Math.floor((diasDesdeEpoch + 4) / 7); // semanas começando na segunda
  const tema = semana % 2 === 0 ? "escuro" : "claro";
  const fraseN = (Math.floor(semana / 2) % 3) + 1;
  const arte = ARTES.find((a) => a.dia === diaAlvo && a.tema === tema && a.id.endsWith(`-${fraseN}`));
  if (!arte) throw new Error(`Nenhuma arte cadastrada para ${diaAlvo} (${tema}, frase ${fraseN}).`);
  return { ...arte, url: `${origem}/artes/${arte.arquivo}` };
}

export function listarArtes(origem: string) {
  return ARTES.map((a) => ({ ...a, url: `${origem}/artes/${a.arquivo}` }));
}
