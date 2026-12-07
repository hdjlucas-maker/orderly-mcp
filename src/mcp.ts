import { Env, ToolError } from "./env";
import { escolherArte, listarArtes } from "./artes";
import { postarBluesky, postarInstagram, postarLinkedin, statusConexoes } from "./redes";
import { lerMensagensInstagram, responderInstagram } from "./direct";

const VERSAO_PROTOCOLO = "2025-06-18";

type Ferramenta = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  executar: (args: any, env: Env, origem: string) => Promise<unknown>;
};

const FERRAMENTAS: Ferramenta[] = [
  {
    name: "gerar_arte",
    description:
      "Escolhe a arte do dia na biblioteca da Orderly (1080x1350, JPEG) e devolve a URL pública, a frase e o fundo. Sem 'dia', usa o dia de hoje no fuso de São Paulo.",
    inputSchema: {
      type: "object",
      properties: {
        dia: {
          type: "string",
          enum: ["segunda", "terca", "quarta", "quinta", "sexta", "sabado", "domingo"],
          description: "Opcional: força o dia da semana.",
        },
      },
    },
    executar: async (args, _env, origem) => escolherArte(origem, args?.dia),
  },
  {
    name: "listar_artes",
    description: "Lista todas as 42 artes da biblioteca com frase, dia, fundo e URL.",
    inputSchema: { type: "object", properties: {} },
    executar: async (_a, _e, origem) => listarArtes(origem),
  },
  {
    name: "postar_instagram",
    description:
      "Publica um post de imagem no Instagram @sistemadeatendimento24horas. Devolve o link do post.",
    inputSchema: {
      type: "object",
      properties: {
        legenda: { type: "string", description: "Legenda completa (até 2200 caracteres)." },
        imagem_url: { type: "string", description: "URL pública da imagem JPEG (use a URL de gerar_arte)." },
      },
      required: ["legenda", "imagem_url"],
    },
    executar: async (a, env) => postarInstagram(env, a.legenda, a.imagem_url),
  },
  {
    name: "postar_bluesky",
    description:
      "Publica no Bluesky da Orderly. Links no texto ficam clicáveis. Imagem opcional. Devolve o link do post.",
    inputSchema: {
      type: "object",
      properties: {
        texto: { type: "string", description: "Texto do post (até 300 caracteres, contando links)." },
        imagem_url: { type: "string", description: "Opcional: URL pública da imagem JPEG." },
        texto_alternativo: { type: "string", description: "Opcional: descrição da imagem para acessibilidade." },
      },
      required: ["texto"],
    },
    executar: async (a, env, origem) => postarBluesky(env, a.texto, a.imagem_url, a.texto_alternativo, origem),
  },
  {
    name: "postar_linkedin",
    description: "Publica um post no perfil do LinkedIn do Lucas, com imagem opcional. Devolve o link do post.",
    inputSchema: {
      type: "object",
      properties: {
        texto: { type: "string", description: "Texto do post (até 3000 caracteres)." },
        imagem_url: { type: "string", description: "Opcional: URL pública da imagem JPEG ou PNG (use a URL de gerar_arte)." },
        texto_alternativo: { type: "string", description: "Opcional: descrição da imagem para acessibilidade." },
      },
      required: ["texto"],
    },
    executar: async (a, env, origem) => postarLinkedin(env, a.texto, a.imagem_url, a.texto_alternativo, origem),
  },
  {
    name: "ler_mensagens_instagram",
    description:
      "Lê as conversas do Direct do Instagram com atividade recente. Para cada conversa: cliente, cliente_id, se está aguardando resposta, se a janela de 24 h está aberta e as últimas mensagens (mais antiga primeiro).",
    inputSchema: {
      type: "object",
      properties: { horas: { type: "number", description: "Janela de busca em horas (padrão 24)." } },
    },
    executar: async (a, env) => lerMensagensInstagram(env, a?.horas ?? 24),
  },
  {
    name: "responder_instagram",
    description:
      "Responde um cliente no Direct do Instagram. Recusa sozinho se o cliente nunca escreveu ou se a janela de 24 h já fechou (regra da Meta).",
    inputSchema: {
      type: "object",
      properties: {
        cliente_id: { type: "string", description: "cliente_id vindo de ler_mensagens_instagram." },
        texto: { type: "string", description: "Mensagem para o cliente (até 1000 caracteres)." },
      },
      required: ["cliente_id", "texto"],
    },
    executar: async (a, env) => responderInstagram(env, a.cliente_id, a.texto),
  },
  {
    name: "status_conexoes",
    description:
      "Mostra quais redes estão configuradas, quando o token do Instagram foi renovado e quantos dias faltam para o token do LinkedIn vencer.",
    inputSchema: { type: "object", properties: {} },
    executar: async (_a, env) => statusConexoes(env),
  },
];

type Pedido = { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: any };

function resposta(id: Pedido["id"], result: unknown) {
  return { jsonrpc: "2.0", id, result };
}
function erro(id: Pedido["id"], code: number, message: string) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

async function tratar(p: Pedido, env: Env, origem: string) {
  switch (p.method) {
    case "initialize":
      return resposta(p.id, {
        protocolVersion: p.params?.protocolVersion ?? VERSAO_PROTOCOLO,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "orderly-mcp", version: "1.0.0" },
        instructions:
          "Ferramentas da Orderly para gerar a arte do dia e publicar no Instagram, Bluesky e LinkedIn.",
      });
    case "ping":
      return resposta(p.id, {});
    case "tools/list":
      return resposta(p.id, {
        tools: FERRAMENTAS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
      });
    case "tools/call": {
      const f = FERRAMENTAS.find((t) => t.name === p.params?.name);
      if (!f) return erro(p.id, -32602, `Ferramenta desconhecida: ${p.params?.name}`);
      try {
        const r = await f.executar(p.params?.arguments ?? {}, env, origem);
        return resposta(p.id, { content: [{ type: "text", text: JSON.stringify(r, null, 2) }] });
      } catch (e) {
        const msg = e instanceof ToolError || e instanceof Error ? e.message : String(e);
        return resposta(p.id, { content: [{ type: "text", text: `ERRO: ${msg}` }], isError: true });
      }
    }
    default:
      return erro(p.id, -32601, `Método não suportado: ${p.method}`);
  }
}

/** Atende o protocolo MCP (HTTP "streamable", modo sem sessão, respostas JSON). */
export async function atenderMcp(req: Request, env: Env, origem: string): Promise<Response> {
  if (req.method === "GET") return new Response("SSE não suportado", { status: 405, headers: { allow: "POST" } });
  if (req.method === "DELETE") return new Response(null, { status: 204 });
  if (req.method !== "POST") return new Response("Método não permitido", { status: 405 });

  let corpo: Pedido | Pedido[];
  try {
    corpo = await req.json();
  } catch {
    return Response.json(erro(null, -32700, "JSON inválido"), { status: 400 });
  }

  const lista = Array.isArray(corpo) ? corpo : [corpo];
  const respostas = [];
  for (const p of lista) {
    if (p.id === undefined || p.id === null) continue; // notificações não têm resposta
    respostas.push(await tratar(p, env, origem));
  }
  if (!respostas.length) return new Response(null, { status: 202 });
  return Response.json(Array.isArray(corpo) ? respostas : respostas[0]);
}
