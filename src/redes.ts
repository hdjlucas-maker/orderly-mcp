import { Env, ToolError } from "./env";

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function lerJson(res: Response): Promise<any> {
  const texto = await res.text();
  try {
    return JSON.parse(texto);
  } catch {
    return { bruto: texto.slice(0, 500) };
  }
}

function contarGrafemas(texto: string): number {
  return [...new Intl.Segmenter("pt-BR", { granularity: "grapheme" }).segment(texto)].length;
}

/* ------------------------------------------------------------------ Bluesky */

/** Marca os links do texto para que fiquem clicáveis no Bluesky (posições em bytes UTF-8). */
function facetasDeLinks(texto: string) {
  const enc = new TextEncoder();
  const facetas: any[] = [];
  for (const m of texto.matchAll(/https?:\/\/[^\s]+/g)) {
    const url = m[0].replace(/[.,;:!?)\]]+$/, "");
    const inicio = enc.encode(texto.slice(0, m.index)).length;
    facetas.push({
      index: { byteStart: inicio, byteEnd: inicio + enc.encode(url).length },
      features: [{ $type: "app.bsky.richtext.facet#link", uri: url }],
    });
  }
  return facetas;
}

/** Baixa a imagem; se for uma arte do próprio Worker, lê direto da biblioteca (o Worker não pode chamar a si mesmo). */
async function baixarImagem(env: Env, imagemUrl: string, origem: string): Promise<Response> {
  const url = new URL(imagemUrl);
  if (url.origin === origem) return env.ASSETS.fetch(new Request(url.toString()));
  return fetch(url.toString());
}

export async function postarBluesky(
  env: Env,
  texto: string,
  imagemUrl: string | undefined,
  textoAlternativo: string | undefined,
  origem: string,
) {
  if (!env.BSKY_APP_PASSWORD) throw new ToolError("BSKY_APP_PASSWORD não configurado no Worker.");
  const grafemas = contarGrafemas(texto);
  if (grafemas > 300) throw new ToolError(`Texto com ${grafemas} caracteres; o Bluesky aceita no máximo 300.`);

  const sessaoRes = await fetch("https://bsky.social/xrpc/com.atproto.server.createSession", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ identifier: env.BSKY_HANDLE, password: env.BSKY_APP_PASSWORD }),
  });
  const sessao = await lerJson(sessaoRes);
  if (!sessaoRes.ok) throw new ToolError(`Bluesky recusou o login: ${JSON.stringify(sessao)}`);

  const registro: any = {
    $type: "app.bsky.feed.post",
    text: texto,
    createdAt: new Date().toISOString(),
    langs: ["pt"],
  };
  const facetas = facetasDeLinks(texto);
  if (facetas.length) registro.facets = facetas;

  if (imagemUrl) {
    const img = await baixarImagem(env, imagemUrl, origem);
    if (!img.ok) throw new ToolError(`Não consegui baixar a imagem ${imagemUrl} (HTTP ${img.status}).`);
    const blobRes = await fetch("https://bsky.social/xrpc/com.atproto.repo.uploadBlob", {
      method: "POST",
      headers: { authorization: `Bearer ${sessao.accessJwt}`, "content-type": "image/jpeg" },
      body: await img.arrayBuffer(),
    });
    const blob = await lerJson(blobRes);
    if (!blobRes.ok) throw new ToolError(`Bluesky recusou a imagem: ${JSON.stringify(blob)}`);
    registro.embed = {
      $type: "app.bsky.embed.images",
      images: [{ alt: textoAlternativo ?? "", image: blob.blob, aspectRatio: { width: 1080, height: 1350 } }],
    };
  }

  const postRes = await fetch("https://bsky.social/xrpc/com.atproto.repo.createRecord", {
    method: "POST",
    headers: { authorization: `Bearer ${sessao.accessJwt}`, "content-type": "application/json" },
    body: JSON.stringify({ repo: sessao.did, collection: "app.bsky.feed.post", record: registro }),
  });
  const post = await lerJson(postRes);
  if (!postRes.ok) throw new ToolError(`Bluesky recusou o post: ${JSON.stringify(post)}`);
  const rkey = String(post.uri).split("/").pop();
  return { rede: "Bluesky", link: `https://bsky.app/profile/${env.BSKY_HANDLE}/post/${rkey}` };
}

/* ---------------------------------------------------------------- Instagram */

async function tokenInstagram(env: Env): Promise<string> {
  const salvo = await env.KV.get("ig_token");
  const token = salvo ?? env.IG_ACCESS_TOKEN;
  if (!token) throw new ToolError("IG_ACCESS_TOKEN não configurado no Worker.");
  return token;
}

export async function postarInstagram(env: Env, legenda: string, imagemUrl: string) {
  if (!env.IG_USER_ID) throw new ToolError("IG_USER_ID não configurado no Worker.");
  if (legenda.length > 2200) throw new ToolError(`Legenda com ${legenda.length} caracteres; o Instagram aceita 2200.`);
  const token = await tokenInstagram(env);
  const base = `https://${env.IG_GRAPH_HOST}/${env.IG_API_VERSION}`;

  // 1. Cria o contêiner da mídia
  const criarRes = await fetch(`${base}/${env.IG_USER_ID}/media`, {
    method: "POST",
    body: new URLSearchParams({ image_url: imagemUrl, caption: legenda, access_token: token }),
  });
  const criar = await lerJson(criarRes);
  if (!criarRes.ok || !criar.id) throw new ToolError(`Instagram recusou a mídia: ${JSON.stringify(criar)}`);

  // 2. Espera o Instagram processar a imagem
  let status = "IN_PROGRESS";
  for (let i = 0; i < 10 && status !== "FINISHED"; i++) {
    await espera(2000);
    const st = await lerJson(await fetch(`${base}/${criar.id}?fields=status_code&access_token=${token}`));
    status = st.status_code ?? status;
    if (status === "ERROR" || status === "EXPIRED") throw new ToolError(`Instagram não processou a imagem: ${JSON.stringify(st)}`);
  }
  if (status !== "FINISHED") throw new ToolError("Instagram demorou demais para processar a imagem (20 s).");

  // 3. Publica
  const pubRes = await fetch(`${base}/${env.IG_USER_ID}/media_publish`, {
    method: "POST",
    body: new URLSearchParams({ creation_id: criar.id, access_token: token }),
  });
  const pub = await lerJson(pubRes);
  if (!pubRes.ok || !pub.id) throw new ToolError(`Instagram recusou a publicação: ${JSON.stringify(pub)}`);

  const info = await lerJson(await fetch(`${base}/${pub.id}?fields=permalink&access_token=${token}`));
  return { rede: "Instagram", link: info.permalink ?? `id ${pub.id}` };
}

/** Renova o token longo do Instagram (vale 60 dias) e guarda no KV. */
export async function renovarTokenInstagram(env: Env) {
  // Token "EAA" (usuário do sistema, via Facebook) não expira e não usa esta renovação
  if (env.IG_GRAPH_HOST !== "graph.instagram.com") {
    return { renovado: false, motivo: "token de usuário do sistema: não expira" };
  }
  const token = await tokenInstagram(env);
  const res = await fetch(
    `https://${env.IG_GRAPH_HOST}/refresh_access_token?grant_type=ig_refresh_token&access_token=${token}`,
  );
  const dados = await lerJson(res);
  if (!res.ok || !dados.access_token) throw new ToolError(`Falha ao renovar o token do Instagram: ${JSON.stringify(dados)}`);
  await env.KV.put("ig_token", dados.access_token);
  await env.KV.put("ig_token_renovado_em", new Date().toISOString());
  return { renovado: true, expira_em_dias: Math.round((dados.expires_in ?? 0) / 86400) };
}

/* ----------------------------------------------------------------- LinkedIn */

/** Envia a imagem ao LinkedIn (registerUpload + PUT) e devolve o URN do asset para o post. */
async function enviarImagemLinkedin(env: Env, auth: Record<string, string>, autor: string, imagemUrl: string, origem: string) {
  const img = await baixarImagem(env, imagemUrl, origem);
  if (!img.ok) throw new ToolError(`Não consegui baixar a imagem (${img.status}): ${imagemUrl}`);
  const bytes = await img.arrayBuffer();

  const regRes = await fetch("https://api.linkedin.com/v2/assets?action=registerUpload", {
    method: "POST",
    headers: { ...auth, "content-type": "application/json", "X-Restli-Protocol-Version": "2.0.0" },
    body: JSON.stringify({
      registerUploadRequest: {
        recipes: ["urn:li:digitalmediaRecipe:feedshare-image"],
        owner: autor,
        serviceRelationships: [{ relationshipType: "OWNER", identifier: "urn:li:userGeneratedContent" }],
      },
    }),
  });
  const reg = await lerJson(regRes);
  const uploadUrl = reg?.value?.uploadMechanism?.["com.linkedin.digitalmedia.uploadMechanism.MediaUploadHttpRequest"]?.uploadUrl;
  const asset = reg?.value?.asset;
  if (!regRes.ok || !uploadUrl || !asset) throw new ToolError(`LinkedIn recusou o envio da imagem: ${JSON.stringify(reg)}`);

  const up = await fetch(uploadUrl, {
    method: "PUT",
    headers: { ...auth, "content-type": img.headers.get("content-type") ?? "image/jpeg" },
    body: bytes,
  });
  if (!up.ok) throw new ToolError(`LinkedIn não aceitou a imagem (${up.status}): ${(await up.text()).slice(0, 300)}`);
  return asset as string;
}

export async function postarLinkedin(env: Env, texto: string, imagemUrl?: string, textoAlternativo?: string, origem = "") {
  if (!env.LINKEDIN_ACCESS_TOKEN) throw new ToolError("LINKEDIN_ACCESS_TOKEN não configurado no Worker.");
  if (texto.length > 3000) throw new ToolError(`Texto com ${texto.length} caracteres; o LinkedIn aceita 3000.`);
  const auth = { authorization: `Bearer ${env.LINKEDIN_ACCESS_TOKEN}` };

  let autor = env.LINKEDIN_PERSON_URN;
  if (!autor) {
    const euRes = await fetch("https://api.linkedin.com/v2/userinfo", { headers: auth });
    const eu = await lerJson(euRes);
    if (!euRes.ok || !eu.sub) throw new ToolError(`LinkedIn não identificou o perfil: ${JSON.stringify(eu)}`);
    autor = `urn:li:person:${eu.sub}`;
  }

  const asset = imagemUrl ? await enviarImagemLinkedin(env, auth, autor, imagemUrl, origem) : null;
  const conteudo = asset
    ? {
        shareCommentary: { text: texto },
        shareMediaCategory: "IMAGE",
        media: [{ status: "READY", media: asset, description: { text: (textoAlternativo ?? "").slice(0, 200) } }],
      }
    : { shareCommentary: { text: texto }, shareMediaCategory: "NONE" };

  const res = await fetch("https://api.linkedin.com/v2/ugcPosts", {
    method: "POST",
    headers: { ...auth, "content-type": "application/json", "X-Restli-Protocol-Version": "2.0.0" },
    body: JSON.stringify({
      author: autor,
      lifecycleState: "PUBLISHED",
      specificContent: {
        "com.linkedin.ugc.ShareContent": conteudo,
      },
      visibility: { "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC" },
    }),
  });
  const dados = await lerJson(res);
  if (!res.ok) throw new ToolError(`LinkedIn recusou o post: ${JSON.stringify(dados)}`);
  const id = res.headers.get("x-restli-id") ?? dados.id;
  return { rede: "LinkedIn", link: id ? `https://www.linkedin.com/feed/update/${id}` : "publicado" };
}

/* ------------------------------------------------------------------- Status */

export async function statusConexoes(env: Env) {
  const igRenovado = await env.KV.get("ig_token_renovado_em");
  let linkedinDiasRestantes: number | null = null;
  if (env.LINKEDIN_TOKEN_CRIADO_EM) {
    const criado = Date.parse(env.LINKEDIN_TOKEN_CRIADO_EM);
    if (!Number.isNaN(criado)) linkedinDiasRestantes = 60 - Math.floor((Date.now() - criado) / 86_400_000);
  }
  return {
    bluesky: { configurado: Boolean(env.BSKY_APP_PASSWORD), conta: env.BSKY_HANDLE },
    instagram: {
      configurado: Boolean(env.IG_USER_ID && (env.IG_ACCESS_TOKEN || (await env.KV.get("ig_token")))),
      token_renovado_em:
        env.IG_GRAPH_HOST !== "graph.instagram.com"
          ? "não se aplica: token de usuário do sistema, não expira"
          : (igRenovado ?? "ainda não renovado automaticamente"),
    },
    linkedin: {
      configurado: Boolean(env.LINKEDIN_ACCESS_TOKEN),
      dias_ate_vencer: linkedinDiasRestantes,
      aviso:
        linkedinDiasRestantes !== null && linkedinDiasRestantes <= 7
          ? "Token do LinkedIn vence em até 7 dias: gerar um novo."
          : null,
    },
  };
}
