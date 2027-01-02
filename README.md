# Plagiarism Checker & Humanizer

**Check your writing against a source and turn stiff, robotic text into natural human writing — entirely in your browser.**

▶ **Live demo: https://azhruu.github.io/plagiarism-humanizer/**

No account, no server, no uploads: your text never leaves your device.

![JavaScript](https://img.shields.io/badge/JavaScript-vanilla-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![License](https://img.shields.io/badge/license-MIT-blue?style=for-the-badge)
![Status](https://img.shields.io/badge/status-actively%20building-brightgreen?style=for-the-badge)

## Features

- 🔍 **Originality check against multiple sources** — paste one source or add as many as you like (name each one, remove any you don't need) and see the percentage of your wording that overlaps with each, measured by matching 5-word phrases, plus an overall score for wording matched by any source — a phrase shared with two sources is counted once, never twice. Each source's matched phrases are listed under its own score, and every matched passage is highlighted inside your own text so you can see precisely what to rewrite
- ✍️ **Humanizer with tone options** — rewrites stiff formal wording into natural text: simpler word choices, natural contractions ("do not" → "don't"), cleaner phrases ("in order to" → "to"), very long sentences split at a natural joint, short choppy sentences merged with a connector that fits ("It rained hard. However, we went out." → "It rained hard, but we went out."; a repeated pronoun subject drops out — "She opened the door and walked in"), and sentences that keep opening with the same word given a varied opener (a trailing time phrase moves up front, or a discourse opener is added) so the rhythm varies. Questions, quoted speech, "for example" sentences and possible proper names are never merged, and paragraph breaks survive Pick a tone before humanizing: **natural** (the balanced rewrite), **formal** (contractions expanded, casual wording lifted — "can't buy enough" → "cannot purchase sufficient"), or **casual** (further relaxed — "extremely important" → "super key"); switching tone with a result on screen re-runs it instantly so the three can be compared
- 📖 **Bigger rewrite dictionary** — a 500-entry synonym dictionary, including verb forms ("utilized" → "used", "purchased" → "bought", "purchasing" → "buying"), plus 164 phrase-level rewrites that keep the grammar intact ("in spite of" → "despite", "made a decision" → "decided", "the majority of" → "most", "take advantage of" → "use"); the formal and casual tones get their own extra swaps too ("yeah, also check" → "yes, additionally examine" formal; "mother" → "mom", "a lot of" → "loads of" casual)
- 🎚️ **Rewrite strength + before–after diff** — light only smooths phrases and contractions and leaves your word choices and sentence structure alone, medium is the balanced rewrite (including the sentence restructuring above), and strong adds extra phrase/word swaps, splits long sentences sooner and merges choppier sentences more eagerly; under the result, a word-level diff strikes through removed wording and highlights the new wording so every change is visible
- 🧭 **Writing-pattern report** — flags the habits that make text read as robotic: repeated sentence starters (with their share of your sentences), transition-word density per 100 words, and passive-voice hints with an example, and overused content words repeated three or more times (with each word's share of the text), plus plain "worth fixing" notes when a pattern is heavy
- 📊 **Live writing stats** — word and sentence counts, average sentence length, sentence-rhythm spread, unique-word ratio, Flesch readability score, longest sentence and reading time, updated as you type, with live character counts (with and without spaces) beside the word counts in both the editor and the result box for character-limited briefs
- 📄 **Exportable originality report** — after a check, download the result as a Markdown or plain-text report (date, your word count, overall and per-source scores, each source's matched phrases, the matched passages in your own wording, your text as checked, and the method note) or copy a short summary to paste anywhere; the export buttons stay disabled until a check has actually run, and editing your text or a source clears the old result so a report can never describe stale input
- 🕘 **History + instant samples** — every originality check and humanize is saved to a history list in your browser's localStorage (newest first, up to 20, identical repeats collapsed): restore any entry to get its text, sources, tone/strength and result back, delete entries one by one, or clear the whole list; nothing is uploaded, and the tool still works where storage is blocked. Three one-click sample texts let you try it instantly — an essay paragraph that overlaps its source (scores 31%, matches highlighted), a stiff robotic report for the humanizer, and a piece of clean natural writing that scores 0%
- 📥 **Import a draft file** — load your text from a local `.txt` or `.md` file with the import button, or drag and drop the file straight onto the editor; plain-text files up to 2 MB are accepted (a stray PDF or image is refused with a clear message), the file is read in your browser only, and importing clears any stale result just like editing by hand
- 📋 **Copy, download or reuse** — copy the humanized result, download it as a dated plain-text file named for its tone and strength (manual edits in the result box are included, and its live word count stays honest as you edit), or drop it straight back into the editor to check and refine it again
- 🌗 **Light & dark themes** — a theme toggle at the top switches between the dark theme and a light one; your choice is remembered in this browser, and until you pick one the tool follows your system setting. The final polish pass also added a skip link, real panel headings, visible keyboard focus rings, a live region announcing check results, reduced-motion support and a small-screen layout
- 🔒 **Private by design** — zero dependencies, no tracking, nothing sent anywhere

## How the check works

Originality is measured against the source you paste in: the tool compares overlapping 5-word sequences between your text and the source and reports how much of your phrasing is shared. That makes it ideal for checking your draft against an article, essay or document you are working from. It is not a search against the whole web.

## Run it

Open `index.html` in any browser, or serve the folder:

```bash
python3 -m http.server 8000   # http://localhost:8000
```

## Roadmap

See [ROADMAP.md](ROADMAP.md) for what is being built next.

## License

MIT
