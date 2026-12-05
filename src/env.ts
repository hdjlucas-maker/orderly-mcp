export interface Env {
  ASSETS: Fetcher;
  KV: KVNamespace;

  // Segredo que forma o endereço do conector: /mcp/<MCP_SECRET>
  MCP_SECRET: string;

  // Bluesky
  BSKY_HANDLE: string;
  BSKY_APP_PASSWORD?: string;

  // Instagram (API com login do Instagram)
  IG_GRAPH_HOST: string;
  IG_API_VERSION: string;
  IG_USER_ID?: string;
  IG_ACCESS_TOKEN?: string; // token inicial; os renovados ficam no KV

  // LinkedIn
  LINKEDIN_ACCESS_TOKEN?: string;
  LINKEDIN_PERSON_URN?: string; // opcional: urn:li:person:xxxx
  LINKEDIN_TOKEN_CRIADO_EM?: string; // AAAA-MM-DD, para avisar antes de vencer
}

export class ToolError extends Error {}
