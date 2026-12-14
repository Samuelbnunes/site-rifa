"""Gera os recortes da arte oficial (assets/banner-original.jpg).

Uso (na raiz do projeto):  python tools/recortar.py
Requer Pillow:             python -m pip install pillow
"""
from pathlib import Path
from PIL import Image

RAIZ = Path(__file__).resolve().parent.parent
ASSETS = RAIZ / "assets"
ORIGEM = ASSETS / "banner-original.jpg"

# nome -> (x1, y1, x2, y2, formatos)
RECORTES = {
    "og": ((0, 83, 1200, 895), ("jpg",)),
    "produtos-masculino": ((325, 84, 910, 246), ("webp", "jpg")),
    "produtos-feminino": ((335, 482, 850, 632), ("webp", "jpg")),
}


def main() -> None:
    img = Image.open(ORIGEM).convert("RGB")
    for nome, (caixa, formatos) in RECORTES.items():
        rec = img.crop(caixa)
        for fmt in formatos:
            destino = ASSETS / f"{nome}.{fmt}"
            if fmt == "webp":
                rec.save(destino, "WEBP", quality=82, method=6)
            else:
                rec.save(destino, "JPEG", quality=82, optimize=True, progressive=True)
            print(f"{destino.name}: {rec.size[0]}x{rec.size[1]} ({destino.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
