import { Env } from "./env";
import { atenderMcp } from "./mcp";
import { renovarTokenInstagram } from "./redes";

/** Compara dois textos sem vazar, pelo tempo de resposta, quantos caracteres batem. */
function iguais(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);

    // Endereço do conector: /mcp/<MCP_SECRET>
    if (url.pathname.startsWith("/mcp/")) {
      const segredo = url.pathname.slice("/mcp/".length).replace(/\/$/, "");
      if (!env.MCP_SECRET || env.MCP_SECRET.length < 24 || !iguais(segredo, env.MCP_SECRET)) {
        return new Response("Não encontrado", { status: 404 });
      }
      return atenderMcp(req, env, url.origin);
    }

    if (url.pathname === "/" || url.pathname === "") {
      return new Response("orderly-mcp no ar.", { headers: { "content-type": "text/plain; charset=utf-8" } });
    }

    // Artes e demais arquivos estáticos
    return env.ASSETS.fetch(req);
  },

  // Toda segunda: renova o token do Instagram antes de ele vencer
  async scheduled(_evento: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      renovarTokenInstagram(env).catch((e) => console.error("Renovação do token do Instagram falhou:", e)),
    );
  },
} satisfies ExportedHandler<Env>;
