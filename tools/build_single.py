"""
Self-contained build: one HTML file with CSS, JS, layout and every image inlined
(images as base64 data URIs). Works from the iPad Files app, QuickLook, AirDrop, email.

    python3 tools/build_single.py            # -> dist/Life_Kiosk.html

dist/ is git-ignored on purpose: the sprites inside are recoloured Messy-pack art, whose
licence forbids redistribution, so keep the single file for your own devices only.
"""
import base64, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
rd = lambda p: open(os.path.join(ROOT, p), encoding="utf-8").read()
b64 = lambda p: "data:image/png;base64," + base64.b64encode(open(os.path.join(ROOT, p), "rb").read()).decode()


def main(out="dist/Life_Kiosk.html"):
    html = rd("index.html")
    emb = {"./assets/atlas.png": b64("assets/atlas.png"), "./assets/maddy.png": b64("assets/maddy.png"),
           "./assets/ivy.png": b64("assets/ivy.png")}
    css = rd("css/style.css")
    html = re.sub(r'<link rel="stylesheet" href="css/style.css[^"]*">', lambda m: "<style>\n" + css + "\n</style>", html)
    icon = b64("assets/icon-180.png")
    html = re.sub(r'<link rel="(?:apple-touch-icon|icon)" href="assets/icon-180.png">',
                  lambda m: m.group(0).replace("assets/icon-180.png", icon), html)
    html = re.sub(r'<link rel="manifest"[^>]*>\n?', "", html)

    def inline(m):
        src = m.group(1)
        code = rd(src).replace("</script", "<\\/script")
        if src == "assets/manifest.js":
            code = "window.EMBEDDED = " + __import__("json").dumps(emb) + ";\n" + code
        return "<script>\n" + code + "\n</script>"
    html = re.sub(r'<script src="([^"?]+)(?:\?[^"]*)?"></script>', inline, html)
    dest = os.path.join(ROOT, out)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    open(dest, "w", encoding="utf-8").write(html)
    print(f"{out}: {len(html) / 1024:.0f} KB, {html.count('data:image')} embedded images")


if __name__ == "__main__":
    main(*sys.argv[1:])
