# Plagiarism Checker & Humanizer

**Two simple tools in your browser: check your text's plagiarism percentage, or humanize it.**

▶ **Live demo: https://azhruu.github.io/plagiarism-humanizer/**

No account, no server, no uploads: your text never leaves your device.

![JavaScript](https://img.shields.io/badge/JavaScript-vanilla-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![License](https://img.shields.io/badge/license-MIT-blue?style=for-the-badge)

## The two options

1. **🔍 Plagiarism Check** — paste or upload your text (.txt / .md), paste the original source text, press **Check Plagiarism**, and see one big percentage showing how much of your wording matches the source, with the matching phrases listed.
2. **✍️ Humanizer** — paste or upload your text, press **Humanize Text**, and copy the rewritten, natural-sounding result.

## How the check works

The percentage is measured against the source you paste in: the tool compares overlapping 5-word phrases between your text and the source and reports how much of your phrasing is shared. It is not a search against the whole web.

## Run it

Open `index.html` in any browser, or serve the folder:

```bash
python3 -m http.server 8000   # http://localhost:8000
```

## License

MIT
