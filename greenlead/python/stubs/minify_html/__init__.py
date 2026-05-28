"""Lightweight stub for minify-html on platforms without prebuilt wheels (e.g. win-arm64)."""

def minify(html: str, **kwargs) -> str:
    return html
