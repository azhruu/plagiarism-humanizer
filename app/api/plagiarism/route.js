import { NextResponse } from 'next/server';

/* Plagiarism check:
   1. Split the text into sentences.
   2. Search each sentence (exact phrase) on the web via Tavily (free tier).
   3. A sentence is "matched" when a result actually contains its wording.
   4. Percentage = words in matched sentences / total words.
   No fake or random results: without a search API key this returns an error. */

const MAX_SENTENCES = 20; // one search API call per sentence

function splitSentences(text) {
  return (text.match(/[^.!?\n]+[.!?]+["')\]]*|[^.!?\n]+$/g) || [])
    .map((s) => s.trim())
    .filter(Boolean);
}

const wordCount = (s) => s.split(/\s+/).filter(Boolean).length;

const normalize = (s) =>
  s
    .toLowerCase()
    .replace(/<[^>]*>/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/* Matched only if the result really contains the sentence's wording:
   the exact normalized phrase, or at least 80% of its words in order
   as one run inside the result text. */
function resultMatches(sentence, resultText) {
  const needle = normalize(sentence);
  const haystack = normalize(resultText);
  if (!needle || !haystack) return false;
  if (haystack.includes(needle)) return true;
  const words = needle.split(' ');
  const runLength = Math.ceil(words.length * 0.8);
  for (let i = 0; i + runLength <= words.length; i++) {
    if (haystack.includes(words.slice(i, i + runLength).join(' '))) return true;
  }
  return false;
}

async function searchSentence(sentence, apiKey) {
  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      query: `"${sentence.replace(/"/g, '')}"`,
      search_depth: 'advanced',
      max_results: 10,
      include_answer: false,
      include_raw_content: true,
    }),
  });
  if (!res.ok) {
    throw new Error(
      res.status === 429
        ? 'Tavily free credits are used up for this month. They reset on the 1st.'
        : `Search API error (${res.status}). Check your TAVILY_API_KEY.`
    );
  }
  const data = await res.json();
  return data.results || [];
}

export async function POST(request) {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: 'TAVILY_API_KEY is not set. Add it to .env.local (see .env.example).' },
      { status: 500 }
    );
  }

  const { text } = await request.json().catch(() => ({}));
  if (!text?.trim()) {
    return NextResponse.json({ error: 'Please paste some text first.' }, { status: 400 });
  }

  const sentences = splitSentences(text);
  const checkable = sentences.filter((s) => wordCount(s) >= 6).slice(0, MAX_SENTENCES);
  if (!checkable.length) {
    return NextResponse.json(
      { error: 'Text is too short to check. Paste at least one full sentence.' },
      { status: 400 }
    );
  }

  try {
    const sourcesByUrl = new Map();
    const matched = new Set();

    for (const sentence of checkable) {
      const results = await searchSentence(sentence, apiKey);
      for (const result of results) {
        if (resultMatches(sentence, `${result.title || ''} ${result.content || ''} ${result.raw_content || ''}`)) {
          matched.add(sentence);
          if (!sourcesByUrl.has(result.url)) {
            sourcesByUrl.set(result.url, { title: result.title, url: result.url });
          }
          break;
        }
      }
    }

    const totalWords = wordCount(text);
    const matchedWords = checkable
      .filter((s) => matched.has(s))
      .reduce((sum, s) => sum + wordCount(s), 0);
    const percent = totalWords ? Math.round((matchedWords / totalWords) * 100) : 0;

    const checkedSentences = sentences.filter((s) => wordCount(s) >= 6).length;
    return NextResponse.json({
      percent,
      sentences: sentences.map((s) => ({ text: s, matched: matched.has(s) })),
      sources: [...sourcesByUrl.values()],
      note:
        checkedSentences > MAX_SENTENCES
          ? `Checked the first ${MAX_SENTENCES} of ${checkedSentences} sentences.`
          : '',
    });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Check failed.' }, { status: 502 });
  }
}
