from __future__ import annotations

from html import escape, unescape
from html.parser import HTMLParser
import re

ALLOWED_TAGS = frozenset({"p", "br", "strong", "em", "u", "ul", "ol", "li"})
VOID_TAGS = frozenset({"br"})
TAG_ALIASES = {
    "b": "strong",
    "i": "em",
    "div": "p",
}
DROP_WITH_CONTENT_TAGS = frozenset({
    "script",
    "style",
    "iframe",
    "object",
    "embed",
    "svg",
    "math",
    "noscript",
    "template",
    "head",
    "title",
})
BLOCK_HTML_TAGS = frozenset({"p", "ul", "ol", "li"})


class _AllowlistAnnouncementParser(HTMLParser):
    """Parse announcement content into constrained, attribute-free HTML."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self._stack: list[str] = []
        self._drop_depth = 0
        self._parts: list[str] = []
        self._has_allowed_markup = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        del attrs
        lowered = tag.lower()
        if lowered in DROP_WITH_CONTENT_TAGS:
            self._drop_depth += 1
            return
        if self._drop_depth > 0:
            return

        normalized = TAG_ALIASES.get(lowered, lowered)
        if normalized not in ALLOWED_TAGS:
            return

        self._has_allowed_markup = True
        if normalized in VOID_TAGS:
            self._parts.append("<br>")
            return

        # Prevent nested identical inline/block wrappers except nested lists.
        if normalized in {"p", "li"} and normalized in self._stack:
            return
        self._stack.append(normalized)
        self._parts.append(f"<{normalized}>")

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        del attrs
        lowered = tag.lower()
        if lowered in DROP_WITH_CONTENT_TAGS or self._drop_depth > 0:
            return
        normalized = TAG_ALIASES.get(lowered, lowered)
        if normalized in VOID_TAGS:
            self._has_allowed_markup = True
            self._parts.append("<br>")

    def handle_endtag(self, tag: str) -> None:
        lowered = tag.lower()
        if lowered in DROP_WITH_CONTENT_TAGS:
            if self._drop_depth > 0:
                self._drop_depth -= 1
            return
        if self._drop_depth > 0:
            return

        normalized = TAG_ALIASES.get(lowered, lowered)
        if normalized not in ALLOWED_TAGS or normalized in VOID_TAGS:
            return
        if normalized not in self._stack:
            return

        while self._stack:
            top = self._stack.pop()
            self._parts.append(f"</{top}>")
            if top == normalized:
                break

    def handle_data(self, data: str) -> None:
        if self._drop_depth > 0 or not data:
            return
        self._parts.append(escape(data, quote=False))

    def result(self) -> str:
        while self._stack:
            top = self._stack.pop()
            self._parts.append(f"</{top}>")
        joined = "".join(self._parts).strip()
        if not self._has_allowed_markup:
            return unescape(joined).strip()
        # Collapse empty formatting pairs while leaving intentional breaks intact.
        for _ in range(3):
            joined = re.sub(r"<(strong|em|u|p|ul|ol|li)>\s*</\1>", "", joined)
        return joined.strip()


class _PlainTextAnnouncementParser(HTMLParser):
    """Extract readable plain text from sanitized announcement HTML."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self._drop_depth = 0
        self._parts: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        del attrs
        lowered = tag.lower()
        if lowered in DROP_WITH_CONTENT_TAGS:
            self._drop_depth += 1
            return
        if self._drop_depth > 0:
            return
        normalized = TAG_ALIASES.get(lowered, lowered)
        if normalized == "br":
            self._parts.append("\n")
        elif normalized == "li":
            if self._parts and not self._parts[-1].endswith("\n"):
                self._parts.append("\n")
            self._parts.append("- ")
        elif normalized in {"p", "ul", "ol"}:
            if self._parts and not self._parts[-1].endswith("\n"):
                self._parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        lowered = tag.lower()
        if lowered in DROP_WITH_CONTENT_TAGS:
            if self._drop_depth > 0:
                self._drop_depth -= 1
            return
        if self._drop_depth > 0:
            return
        normalized = TAG_ALIASES.get(lowered, lowered)
        if normalized in BLOCK_HTML_TAGS:
            if self._parts and not self._parts[-1].endswith("\n"):
                self._parts.append("\n")

    def handle_data(self, data: str) -> None:
        if self._drop_depth > 0 or not data:
            return
        self._parts.append(data)

    def result(self) -> str:
        text = "".join(self._parts)
        text = re.sub(r"[ \t]+\n", "\n", text)
        text = re.sub(r"\n{3,}", "\n\n", text)
        return text.strip()


def sanitize_announcement_title(raw: str) -> str:
    """Strip HTML tags/control chars from announcement headlines."""
    plain = announcement_html_to_plain_text(raw)
    return re.sub(r"\s+", " ", plain).strip()


def sanitize_announcement_html(raw: str) -> str:
    """Sanitize announcement body to safe allowlisted formatting or plain text."""
    stripped = (raw or "").strip()
    if not stripped:
        return ""
    if "<" not in stripped and ">" not in stripped:
        return stripped
    parser = _AllowlistAnnouncementParser()
    parser.feed(stripped)
    parser.close()
    return parser.result()


def announcement_html_to_plain_text(raw: str) -> str:
    """Convert plain-text or formatted announcement body to clean plain text."""
    stripped = (raw or "").strip()
    if not stripped:
        return ""
    if "<" not in stripped and ">" not in stripped:
        return stripped
    parser = _PlainTextAnnouncementParser()
    parser.feed(stripped)
    parser.close()
    return parser.result()


def render_safe_email_html(raw: str) -> str:
    """Render sanitized announcement content as safe inline email HTML."""
    sanitized = sanitize_announcement_html(raw)
    if not sanitized:
        return ""
    if "<" not in sanitized and ">" not in sanitized:
        return escape(sanitized, quote=False).replace("\n", "<br>")
    # Ensure email inline list & paragraph spacing remains readable across clients.
    styled = sanitized
    styled = styled.replace("<p>", '<p style="margin:0 0 10px 0;">')
    styled = styled.replace("<ul>", '<ul style="margin:0 0 10px 0;padding-left:20px;">')
    styled = styled.replace("<ol>", '<ol style="margin:0 0 10px 0;padding-left:20px;">')
    styled = styled.replace("<li>", '<li style="margin:0 0 4px 0;">')
    return styled
