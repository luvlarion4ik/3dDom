#!/usr/bin/env python3
"""Build the static language editions from the Russian GitHub Pages sources."""
import argparse
import json
import re
from html import escape, unescape
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BASE = "https://luvlarion4ik.github.io/3dDom/"
PAGES = ("index", "technology", "advantages", "readiness-levels", "projects", "custom-project")
LANGUAGES = {
    "ru": ("Русский", "Языки"), "en": ("English", "Languages"),
    "es": ("Español", "Idiomas"), "de": ("Deutsch", "Sprachen"),
    "fr": ("Français", "Langues"),
}
DEMO_TEXT = {
    "en": ("3D House", "Test the form", "Demo form. Use sample details. No enquiry is sent."),
    "es": ("Casa 3D", "Probar el formulario", "Formulario de prueba. Usa datos ficticios. No se envía ninguna solicitud."),
    "de": ("3D-Haus", "Formular testen", "Demoformular. Verwenden Sie Beispieldaten. Es wird keine Anfrage gesendet."),
    "fr": ("Maison 3D", "Tester le formulaire", "Formulaire de démonstration. Utilisez des exemples. Aucune demande n’est envoyée."),
}
PROJECT_SAMPLE = {
    "en": ("These are example designs. The same house image is used for illustration.", "House image used for illustration"),
    "es": ("Estos son diseños de ejemplo. Se utiliza la misma imagen de una casa a modo ilustrativo.", "Imagen ilustrativa de una casa"),
    "de": ("Dies sind Beispielentwürfe. Für alle Entwürfe dient dasselbe Hausbild zur Veranschaulichung.", "Hausbild zur Veranschaulichung"),
    "fr": ("Ces modèles sont des exemples. La même image de maison est utilisée à titre illustratif.", "Image de maison à titre illustratif"),
}
ASSET_FOLDERS = ("css/", "js/", "images/", "videos/")
LOCALIZED_ATTRIBUTES = {"alt", "aria-label", "content", "placeholder", "title"}
CYRILLIC = re.compile(r"[А-Яа-яЁё]")
ATTRIBUTE = re.compile(r"""(?P<prefix>\s+)(?P<name>[\w:-]+)(?P<equals>\s*=\s*)(?P<quote>["'])(?P<value>.*?)(?P=quote)""", re.S)
GENERATED = re.compile(r"(?m)^[ \t]*<!-- BEGIN LOCALES -->\n[\s\S]*?^[ \t]*<!-- END LOCALES -->\n")


def key(value):
    return " ".join(unescape(value).split())


def original(page):
    return GENERATED.sub("", (ROOT / f"{page}.html").read_text())


def localized_path(language, page):
    prefix = "" if language == "ru" else language + "/"
    return prefix + ("" if page == "index" else f"{page}.html")


def generated(markup, indent="    "):
    lines = ["<!-- BEGIN LOCALES -->", *markup, "<!-- END LOCALES -->"]
    return "\n".join(indent + line for line in lines) + "\n"


class Captions(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.strings = {}

    def add(self, value):
        if value and CYRILLIC.search(value):
            self.strings[key(value)] = None

    def handle_data(self, data):
        self.add(data)

    def handle_starttag(self, tag, attributes):
        for name, value in attributes:
            if name in LOCALIZED_ATTRIBUTES:
                self.add(value)


class Translate(HTMLParser):
    def __init__(self, language, mapping):
        super().__init__(convert_charrefs=False)
        self.language = language
        self.mapping = mapping
        self.html = []

    def translate(self, value):
        return self.mapping[key(value)][self.language]

    def handle_starttag(self, tag, attributes):
        del attributes

        def localize(match):
            value = match["value"]
            name = match["name"]
            quote = match["quote"]
            if name in LOCALIZED_ATTRIBUTES and CYRILLIC.search(value):
                value = escape(self.translate(value), quote=True)
            elif tag == "html" and name == "lang":
                value = self.language
            elif name in {"href", "src", "poster"} and value.startswith(ASSET_FOLDERS):
                value = "../" + value
            elif name == "style":
                value = re.sub(r"""(url\(['"]?)(?=(?:images|videos)/)""", r"\1../", value)
            return match["prefix"] + name + match["equals"] + quote + value + quote

        self.html.append(ATTRIBUTE.sub(localize, self.get_starttag_text()))

    handle_startendtag = handle_starttag

    def handle_endtag(self, tag):
        self.html.append(f"</{tag}>")

    def handle_data(self, data):
        if CYRILLIC.search(data):
            value = self.translate(data)
            data = data[:len(data) - len(data.lstrip())] + escape(value, quote=False) + data[len(data.rstrip()):]
        self.html.append(data)

    def handle_decl(self, declaration):
        self.html.append(f"<!{declaration}>")

    def handle_comment(self, data):
        if not CYRILLIC.search(data):
            self.html.append(f"<!--{data}-->")

    def handle_entityref(self, name):
        self.html.append(f"&{name};")

    def handle_charref(self, name):
        self.html.append(f"&#{name};")


def metadata(language, page):
    url = BASE + localized_path(language, page)
    links = [f'<link rel="canonical" href="{url}">']
    for alternate in LANGUAGES:
        target = BASE + localized_path(alternate, page)
        links.append(f'<link rel="alternate" hreflang="{alternate}" href="{target}">')
    links.append(f'<link rel="alternate" hreflang="x-default" href="{BASE + localized_path("ru", page)}">')
    return generated(links)


def switcher(language, page):
    prefix = "" if language == "ru" else "../"
    links = []
    for alternate, (label, _) in LANGUAGES.items():
        path = prefix + localized_path(alternate, page)
        current = ' aria-current="page"' if alternate == language else ""
        links.append(
            f'<li><a href="{path or "./"}" hreflang="{alternate}" lang="{alternate}"{current}>{label}</a></li>'
        )
    label = LANGUAGES[language][1]
    return generated([f'<nav class="locale-nav" aria-label="{label}"><ul>{"".join(links)}</ul></nav>'], "        ")


def international_demo(document, language, page, mapping):
    brand, action, note = map(escape, DEMO_TEXT[language])
    document = re.sub(
        r'<img src="../images/logo\.png" alt="" class="logo(?:-footer)?-img">',
        f'<span class="demo-wordmark">{brand}</span>',
        document,
    )
    phone = escape(mapping["Телефон: +7 (XXX) XXX-XX-XX"][language], quote=False)
    document = re.sub(rf'^[ \t]*<p>{re.escape(phone)}</p>\n', "", document, flags=re.M)
    document = document.replace(
        '<p>Email: info@home3d.ru</p>',
        f'<p><a href="index.html#request-form">{action}</a></p>',
    )
    for source in ("Заполните форму — мы свяжемся с вами", "Расскажите о вашем проекте, и мы подготовим предложение"):
        translated = escape(mapping[source][language], quote=False)
        document = document.replace(f'<p class="block-caption">{translated}</p>', f'<p class="block-caption">{note}</p>')
    document = re.sub(
        r'(<form class="(?:form-request|request-form custom-project-form)" id="(?:requestForm|customProjectForm)")>',
        r'\1 data-local-demo autocomplete="off">',
        document,
    )
    form_button = escape(mapping["Отправить заявку"][language], quote=False)
    document = document.replace(
        f'<button type="submit" class="btn-primary btn-large">{form_button}</button>',
        f'<button type="submit" class="btn-primary btn-large" disabled>{action}</button>',
    )
    if page == "projects":
        caption, illustration = map(escape, PROJECT_SAMPLE[language])
        previous = escape(mapping["Выберите готовое решение под ваши задачи"][language], quote=False)
        document = document.replace(f'<p class="block-caption">{previous}</p>', f'<p class="block-caption">{caption}</p>')
        document = re.sub(r'(<img src="../images/hero/hero-main\.jpg"\s+alt=")[^"]*("\s+class="gallery-main-image")',
                          rf'\g<1>{illustration}\2', document)
        document = re.sub(r'^ {32}<div class="gallery-thumbnails">.*?\n {32}</div>\n', "", document, flags=re.M | re.S)
    return document.replace('    <script src="https://cdn.jsdelivr.net/npm/@emailjs/browser@4/dist/email.min.js"></script>\n', "")


def page_output(language, page, mapping):
    document = original(page)
    if language != "ru":
        translator = Translate(language, mapping)
        translator.feed(document)
        document = "\n".join(line.rstrip() for line in "".join(translator.html).split("\n"))
        document = international_demo(document, language, page, mapping)
        if "</main>" not in document:
            document = document.replace("</header>", "</header>\n    <main>", 1)
            document = document.replace('    <footer class="site-footer">', '    </main>\n    <footer class="site-footer">', 1)
        projects_label = escape(mapping["Проекты домов"][language])
        document = re.sub(
            r'(<div class="footer-links">\s*<h4>[^<]+</h4>\s*<ul>)',
            lambda match: match[0] + f'\n                        <li><a href="projects.html">{projects_label}</a></li>',
            document,
            count=1,
        )
        document = document.replace(
            '<script src="../js/main.js"></script>',
            '<script src="../js/locale-messages.js"></script>\n    <script src="../js/main.js"></script>',
        )
    document = document.replace("</head>", metadata(language, page) + "</head>", 1)
    return document.replace('    <footer class="site-footer">\n',
                            '    <footer class="site-footer">\n' + switcher(language, page), 1)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Verify that generated editions match the inputs.")
    parser.add_argument("--extract", action="store_true", help="Print source captions for translators.")
    args = parser.parse_args()
    captions = Captions()
    for page in PAGES:
        captions.feed(original(page))
    if args.extract:
        print(json.dumps(list(captions.strings), ensure_ascii=False))
        return
    mapping = json.loads((ROOT / "locales/translations.json").read_text())
    issues = []
    for source in captions.strings:
        for language in LANGUAGES.keys() - {"ru"}:
            value = mapping.get(source, {}).get(language)
            if not isinstance(value, str) or not value.strip() or CYRILLIC.search(value):
                issues.append(f"{language}: {source}")
    if issues:
        raise SystemExit("Missing or untranslated captions:\n" + "\n".join(issues))

    stale = []
    for language in LANGUAGES:
        for page in PAGES:
            prefix = "" if language == "ru" else language + "/"
            target = ROOT / (prefix + page + ".html")
            result = page_output(language, page, mapping)
            if args.check and (not target.is_file() or target.read_text() != result):
                stale.append(str(target.relative_to(ROOT)))
            elif not args.check:
                target.parent.mkdir(exist_ok=True)
                target.write_text(result)
    if stale:
        raise SystemExit("Stale generated pages:\n" + "\n".join(stale))


if __name__ == "__main__":
    main()
