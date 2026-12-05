import { Env, ToolError } from "./env";

/**
 * Direct do Instagram.
 * Regra da Meta embutida no código: só responde quem escreveu primeiro e
 * só dentro de 24 horas depois da última mensagem do cliente.
 */

const JANELA_MS = 24 * 60 * 60 * 1000;

async function igGet(env: Env, caminho: string, params: Record<string, string>) {
  const token = (await env.KV.get("ig_token")) ?? env.IG_ACCESS_TOKEN;
  if (!token || !env.IG_USER_ID) throw new ToolError("Instagram não configurado (IG_USER_ID / IG_ACCESS_TOKEN).");
  const url = new URL(`https://${env.IG_GRAPH_HOST}/${env.IG_API_VERSION}/${caminho}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("access_token", token);
  const res = await fetch(url.toString());
  const dados: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new ToolError(`Instagram recusou a leitura (${caminho}): ${JSON.stringify(dados)}`);
  return dados;
}

type Msg = { id: string; texto: string; de: string; de_id: string; em: string; do_cliente: boolean };

function normalizar(env: Env, m: any): Msg {
  const deId = String(m?.from?.id ?? "");
  return {
    id: m.id,
    texto: m.message ?? "(sem texto: áudio, imagem ou figurinha)",
    de: m?.from?.username ?? deId,
    de_id: deId,
    em: m.created_time,
    do_cliente: deId !== env.IG_USER_ID,
  };
}

function situacaoJanela(msgs: Msg[]) {
  const ultimaCliente = msgs.filter((m) => m.do_cliente).map((m) => Date.parse(m.em)).sort((a, b) => b - a)[0];
  if (!ultimaCliente) return { janela_aberta: false, minutos_restantes: 0, ultima_mensagem_cliente_em: null };
  const resta = ultimaCliente + JANELA_MS - Date.now();
  return {
    janela_aberta: resta > 0,
    minutos_restantes: Math.max(0, Math.floor(resta / 60000)),
    ultima_mensagem_cliente_em: new Date(ultimaCliente).toISOString(),
  };
}

/** Lista as conversas com atividade nas últimas `horas` horas, com as mensagens mais recentes. */
export async function lerMensagensInstagram(env: Env, horas = 24) {
  const dados = await igGet(env, `${env.IG_USER_ID}/conversations`, {
    platform: "instagram",
    fields: "id,updated_time,participants,messages.limit(15){id,message,from,created_time}",
    limit: "25",
  });
  const corte = Date.now() - horas * 3600_000;
  const conversas = (dados.data ?? [])
    .filter((c: any) => Date.parse(c.updated_time) >= corte)
    .map((c: any) => {
      const msgs: Msg[] = (c.messages?.data ?? []).map((m: any) => normalizar(env, m)).reverse(); // mais antiga primeiro
      const cliente = (c.participants?.data ?? []).find((p: any) => String(p.id) !== env.IG_USER_ID);
      const ultima = msgs[msgs.length - 1];
      return {
        conversa_id: c.id,
        cliente: cliente?.username ?? cliente?.id ?? "desconhecido",
        cliente_id: cliente?.id ?? null,
        atualizada_em: c.updated_time,
        aguardando_resposta: Boolean(ultima?.do_cliente),
        ...situacaoJanela(msgs),
        mensagens: msgs,
      };
    });
  return { total: conversas.length, conversas };
}

/** Responde um cliente no Direct, recusando fora da janela de 24 horas. */
export async function responderInstagram(env: Env, clienteId: string, texto: string) {
  if (!texto.trim()) throw new ToolError("Texto vazio.");
  if (texto.length > 1000) throw new ToolError(`Mensagem com ${texto.length} caracteres; o Direct aceita 1000.`);

  // Confere a janela de 24 horas antes de enviar
  const conv = await igGet(env, `${env.IG_USER_ID}/conversations`, {
    platform: "instagram",
    user_id: clienteId,
    fields: "messages.limit(15){id,message,from,created_time}",
  });
  const msgs: Msg[] = (conv.data?.[0]?.messages?.data ?? []).map((m: any) => normalizar(env, m));
  const janela = situacaoJanela(msgs);
  if (!msgs.some((m) => m.do_cliente)) {
    throw new ToolError("Este cliente nunca escreveu para a Orderly. Regra: só responder quem falou primeiro.");
  }
  if (!janela.janela_aberta) {
    throw new ToolError(
      `Janela de 24 h fechada (última mensagem do cliente em ${janela.ultima_mensagem_cliente_em}). Não enviar; avisar o Lucas.`,
    );
  }

  const token = (await env.KV.get("ig_token")) ?? env.IG_ACCESS_TOKEN;
  const res = await fetch(`https://${env.IG_GRAPH_HOST}/${env.IG_API_VERSION}/${env.IG_USER_ID}/messages`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ recipient: { id: clienteId }, message: { text: texto } }),
  });
  const dados: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new ToolError(`Instagram recusou o envio: ${JSON.stringify(dados)}`);
  return { enviado: true, mensagem_id: dados.message_id ?? null, minutos_restantes_na_janela: janela.minutos_restantes };
}
