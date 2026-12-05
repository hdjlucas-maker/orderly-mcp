"""Gera a biblioteca de artes da Orderly (1080x1350, JPEG) a partir de um template HTML.

Uso: python3 gerar_artes.py <pasta_arte> [ids...]
Sem ids, gera todas as artes da lista ARTES.
"""
import sys
from pathlib import Path
import base64
from playwright.sync_api import sync_playwright

ARTES = [
    # id, dia, etiqueta, antes, destaque, depois
    ("seg-1", "segunda", "PRESENÇA NO GOOGLE", "Seu concorrente não é melhor. Só ", "aparece primeiro.", ""),
    ("seg-2", "segunda", "PRESENÇA NO GOOGLE", "Quem não te acha no Google, ", "compra do outro.", ""),
    ("seg-3", "segunda", "SITE PROFISSIONAL", "Sem site, você ", "parece menor", " do que é."),
    ("ter-1", "terca", "ATENDIMENTO 24H", "21h40. Cliente chamou. ", "Quem respondeu?", ""),
    ("ter-2", "terca", "ATENDIMENTO 24H", "Seu WhatsApp ", "atendendo sozinho", " enquanto você dorme."),
    ("ter-3", "terca", "ATENDIMENTO 24H", "Resposta em segundos, ", "até no domingo.", ""),
    ("qua-1", "quarta", "SEU TEMPO", "Você virou ", "secretário", " da própria empresa."),
    ("qua-2", "quarta", "SEU TEMPO", "As mesmas 5 perguntas. ", "O dia inteiro.", ""),
    ("qua-3", "quarta", "SEU TEMPO", "Seu tempo vale mais que ", "copiar e colar.", ""),
    ("qui-1", "quinta", "AGENDA ONLINE", "Vai e vem de mensagem ", "espanta cliente.", ""),
    ("qui-2", "quinta", "AGENDA ONLINE", "Horário vago é ", "dinheiro na mesa.", ""),
    ("qui-3", "quinta", "AGENDA ONLINE", "Cliente esqueceu? A agenda ", "lembra por você.", ""),
    ("sex-1", "sexta", "FIM DE SEMANA À VISTA", "Quanto a semana ", "custou no manual?", ""),
    ("sex-2", "sexta", "FIM DE SEMANA À VISTA", "Esforço não escala. ", "Sistema escala.", ""),
    ("sex-3", "sexta", "FIM DE SEMANA À VISTA", "Mais uma semana ", "apagando incêndio?", ""),
    ("sab-1", "sabado", "LOJA ONLINE", "Sábado à noite. ", "Pix caindo sozinho.", ""),
    ("sab-2", "sabado", "LOJA ONLINE", "Sua loja ", "aberta 24h,", " sem você no balcão."),
    ("sab-3", "sabado", "LOJA ONLINE", "Cliente escolhe, paga e ", "você nem viu.", ""),
    ("dom-1", "domingo", "PLANEJE A SEMANA", "Segunda vai ser ", "igual à passada?", ""),
    ("dom-2", "domingo", "PLANEJE A SEMANA", "Organize hoje. ", "Respire a semana.", ""),
    ("dom-3", "domingo", "PLANEJE A SEMANA", "Que gargalo você ", "não quer repetir?", ""),
]

CLARO_CSS = """
body{{color:#04091c;background:
 radial-gradient(700px 520px at 92% 6%, rgba(255,122,24,.20), transparent 70%),
 radial-gradient(760px 560px at 0% 100%, rgba(53,99,245,.16), transparent 70%),
 linear-gradient(160deg,#ffffff 0%,#f6f8ff 60%,#eef4ff 100%);}}
.tag{{color:#ff4d0d}}
.hl{{background-image:linear-gradient(90deg,#ff7a18,#ff4d0d)}}
.wa{{color:#122049}}
.wa strong{{color:#16a34a}}
.pill{{color:#ff4d0d;background:rgba(255,122,24,.10)}}
.brand span{{color:#04091c}}
"""

TEMPLATE = """<!DOCTYPE html><html><head><meta charset="utf-8"><style>
@font-face{{font-family:Sora;font-weight:800;src:url(data:font/woff2;base64,{sora800})}}
@font-face{{font-family:Sora;font-weight:700;src:url(data:font/woff2;base64,{sora700})}}
*{{margin:0;padding:0;box-sizing:border-box}}
body{{width:1080px;height:1350px;overflow:hidden;font-family:Inter,Arial,sans-serif;color:#fff;
background:
 radial-gradient(700px 520px at 92% 6%, rgba(255,122,24,.30), transparent 70%),
 radial-gradient(760px 560px at 0% 100%, rgba(53,99,245,.32), transparent 70%),
 linear-gradient(160deg,#070f28 0%,#04091c 55%,#04091c 100%);}}
.wrap{{position:absolute;inset:0;padding:96px 88px;display:flex;flex-direction:column}}
.brand{{display:flex;align-items:center;gap:22px}}
.brand img{{width:92px;height:92px;border-radius:22px}}
.brand span{{font-family:Sora;font-weight:700;font-size:50px;letter-spacing:-.5px}}
.brand b{{color:#ff7a18}}
.mid{{flex:1;display:flex;flex-direction:column;justify-content:center}}
.tag{{font-family:Inter;font-weight:600;font-size:30px;letter-spacing:6px;color:#ffb43a;margin-bottom:34px}}
h1{{font-family:Sora;font-weight:800;font-size:{fs}px;line-height:1.08;letter-spacing:-2px}}
.hl{{background:linear-gradient(90deg,#ffb43a,#ff7a18 55%,#ff4d0d);-webkit-background-clip:text;background-clip:text;color:transparent}}
.foot{{display:flex;justify-content:space-between;align-items:flex-end}}
.wa{{font-size:32px;font-weight:500;color:#bcd0ff;line-height:1.4}}
.wa strong{{color:#22c55e;font-weight:600}}
.pill{{border:2px solid #ff7a18;border-radius:999px;padding:18px 36px;font-family:Inter;font-weight:600;font-size:34px;color:#ffb43a;background:rgba(255,122,24,.08)}}
{tema_css}</style></head><body><div class="wrap">
<div class="brand"><img src="data:image/png;base64,{logo}"><span>Orderly<b>.</b></span></div>
<div class="mid"><div class="tag">{tag}</div><h1>{antes}<span class="hl">{destaque}</span>{depois}</h1></div>
<div class="foot"><div class="wa">Chame no WhatsApp<br><strong>(21) 97662-0148</strong></div><div class="pill">orderly.tec.br</div></div>
</div></body></html>"""


def font_size(texto: str) -> int:
    n = len(texto)
    if n <= 30:
        return 118
    if n <= 42:
        return 104
    return 92


def main() -> None:
    base = Path(sys.argv[1]).resolve()
    ids = set(sys.argv[2:])
    out = base / "out"
    out.mkdir(exist_ok=True)
    b64 = lambda f: base64.b64encode((base / f).read_bytes()).decode()
    assets = dict(sora800=b64("fonts/sora-latin-800-normal.woff2"),
                  sora700=b64("fonts/sora-latin-700-normal.woff2"), logo=b64("logo-512.png"))
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/usr/bin/google-chrome")
        page = browser.new_page(viewport={"width": 1080, "height": 1350})
        for aid, dia, tag, antes, dest, depois in ARTES:
            if ids and aid not in ids:
                continue
            for tema, css in (("escuro", ""), ("claro", CLARO_CSS.replace("{{", "{").replace("}}", "}"))):
                html = TEMPLATE.format(**assets, tag=tag, antes=antes, destaque=dest, depois=depois,
                                       fs=font_size(antes + dest + depois), tema_css="{tema_css}")
                html = html.replace("{tema_css}", css)
                page.set_content(html)
                page.evaluate("document.fonts.ready")
                page.wait_for_timeout(200)
                page.screenshot(path=str(out / f"{aid}-{tema}.jpg"), type="jpeg", quality=90)
                print("ok", aid, tema)
        browser.close()


if __name__ == "__main__":
    main()
