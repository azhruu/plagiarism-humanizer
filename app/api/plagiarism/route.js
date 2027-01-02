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

/* Score how much of a sentence's wording a result contains:
   the exact phrase / a long run of its words scores 1, otherwise
   the share of its content words present in the result. A sentence
   counts as plagiarised when the best score reaches 0.65, and only
   that share of its words counts toward the percentage — so a
   partly-copied sentence gives partial credit, not all-or-nothing. */
const STOPWORDS = new Set(
  'the a an and or of to in is are was were be been being it its this that these those as at by for with on from'.split(' ')
);

function matchScore(sentence, resultText) {
  const needle = normalize(sentence);
  const haystack = normalize(resultText);
  if (!needle || !haystack) return 0;
  if (haystack.includes(needle)) return 1;
  const words = needle.split(' ');
  const runLength = Math.ceil(words.length * 0.8);
  for (let i = 0; i + runLength <= words.length; i++) {
    if (haystack.includes(words.slice(i, i + runLength).join(' '))) return 1;
  }
  const contentWords = [...new Set(words.filter((w) => w.length > 3 && !STOPWORDS.has(w)))];
  if (!contentWords.length) return 0;
  // The words must appear close together in the result (one passage),
  // not scattered across a whole page — otherwise any long page
  // containing common words would look like a match.
  const wanted = new Set(contentWords);
  const haystackWords = haystack.split(' ');
  const windowSize = Math.max(40, words.length * 3);
  const counts = new Map();
  let distinct = 0;
  let best = 0;
  for (let i = 0; i < haystackWords.length; i++) {
    const word = haystackWords[i];
    if (wanted.has(word)) {
      if (!counts.get(word)) distinct++;
      counts.set(word, (counts.get(word) || 0) + 1);
    }
    if (i >= windowSize) {
      const leaving = haystackWords[i - windowSize];
      if (wanted.has(leaving)) {
        counts.set(leaving, counts.get(leaving) - 1);
        if (!counts.get(leaving)) distinct--;
      }
    }
    if (distinct > best) best = distinct;
    if (best === contentWords.length) break;
  }
  return best / contentWords.length;
}

async function searchSentence(sentence, apiKey) {
  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      query: sentence,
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
    let matchedWords = 0;

    for (const sentence of checkable) {
      const results = await searchSentence(sentence, apiKey);
      let best = 0;
      let bestResult = null;
      for (const result of results) {
        const score = matchScore(
          sentence,
          `${result.title || ''} ${result.content || ''} ${result.raw_content || ''}`
        );
        if (score > best) {
          best = score;
          bestResult = result;
        }
      }
      if (best >= 0.65 && bestResult) {
        matched.add(sentence);
        matchedWords += Math.round(wordCount(sentence) * best);
        if (!sourcesByUrl.has(bestResult.url)) {
          sourcesByUrl.set(bestResult.url, { title: bestResult.title, url: bestResult.url });
        }
      }
    }

    const totalWords = wordCount(text);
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
