# Plagiarism Checker & Humanizer

A very simple web app with only 2 features:

1. **Plagiarism** — paste or upload text (.txt, .docx, .pdf), press **Check**, and see a big plagiarism percentage, matched sentences highlighted, and source links. Each sentence is searched on the web (Brave Search API); the percentage is words in matched sentences ÷ total words. No fake or random results.
2. **Humanizer** — paste or upload text, press **Humanize**, and copy the rewrite in a natural, simple human tone with the same meaning (LLM API).

Dark, minimal, Cursor-style UI. One page, two tabs. No login, no dashboard, no history.

Built with **Next.js + Tailwind CSS**.

▶ **Live: https://plagiarism-humanizer-three.vercel.app/**

## Run it

```bash
npm install
cp .env.example .env.local   # then fill in your API keys
npm run dev                  # http://localhost:3000
```

API keys needed in `.env.local`:

- `OPENAI_API_KEY` — for the Humanizer (https://platform.openai.com/api-keys)
- `BRAVE_SEARCH_API_KEY` — for plagiarism web search (https://api-dashboard.search.brave.com/)

Without a key, that feature shows a clear error instead of fake results.

## Deploy

This app has API routes, so it needs a server — deploy it on Vercel (or any Node host) and add the same two environment variables there. It cannot run on GitHub Pages, which only serves static files.

## License

MIT
