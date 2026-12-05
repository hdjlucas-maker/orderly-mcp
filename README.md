# orderly-mcp

Conector MCP da Orderly. Fica no Cloudflare Workers (plano grátis) e dá ao Claude as "mãos" para:

| Ferramenta | O que faz |
|---|---|
| `gerar_arte` | Escolhe a arte do dia na biblioteca (42 artes, 1080x1350) e devolve a URL |
| `listar_artes` | Lista todas as artes |
| `postar_instagram` | Publica imagem + legenda no @sistemadeatendimento24horas |
| `postar_bluesky` | Publica no Bluesky (links clicáveis, imagem opcional) |
| `postar_linkedin` | Publica texto no perfil do LinkedIn |
| `status_conexoes` | Mostra o que está configurado e quando os tokens vencem |

## Segurança

O conector só responde no endereço `https://orderly-mcp.<sua-conta>.workers.dev/mcp/<MCP_SECRET>`.
Qualquer outro endereço devolve 404. Guarde o `MCP_SECRET` como uma senha: quem tiver o endereço completo consegue postar nas contas.

As artes ficam públicas em `/artes/<arquivo>.jpg`, porque o Instagram precisa baixar a imagem.

## Segredos (configurados no painel do Cloudflare, nunca no código)

| Nome | O que é |
|---|---|
| `MCP_SECRET` | Código longo e aleatório (mínimo 24 caracteres) que forma o endereço do conector |
| `BSKY_APP_PASSWORD` | Senha de app do Bluesky (Configurações → Privacidade e segurança → Senhas de app) |
| `IG_USER_ID` | ID da conta profissional do Instagram |
| `IG_ACCESS_TOKEN` | Token longo da API do Instagram (renovado sozinho toda segunda) |
| `LINKEDIN_ACCESS_TOKEN` | Token do LinkedIn com a permissão `w_member_social` (vence em 60 dias) |

Variáveis em `wrangler.jsonc`:
- `BSKY_HANDLE`: conta do Bluesky (`devlucas77.bsky.social`)
- `IG_GRAPH_HOST`: `graph.instagram.com` (token da API com login do Instagram, começa com `IGAA`). Se o token começar com `EAA`, troque para `graph.facebook.com`.
- `IG_API_VERSION`: versão da API da Meta
- `LINKEDIN_TOKEN_CRIADO_EM`: data em que o token do LinkedIn foi gerado (`AAAA-MM-DD`), para o aviso de vencimento

## KV

O Worker usa um namespace KV para guardar o token renovado do Instagram.
Crie em **Storage & Databases → KV → Create**, com o nome `orderly-mcp`, e cole o id em `wrangler.jsonc` no lugar de `COLE_AQUI_O_ID_DO_KV`.

## Deploy

Ligado ao GitHub pelo Workers Builds: cada `git push` na branch `main` publica sozinho.

## Rodízio das artes

Cada dia da semana tem 3 frases × 2 fundos (escuro e claro).
A cada semana o fundo alterna; a cada 2 semanas a frase muda. Ciclo completo: 6 semanas.

Para refazer as artes: `scripts/gerar_artes.py` (precisa de Python, Playwright, Chrome, fonte Sora e o logo).
