'use strict';

/* Plagiarism Checker & Humanizer — runs entirely in the browser.
   Originality is checked against source text you paste in (word-sequence
   overlap), plus writing-pattern stats. Humanizing rewrites wording,
   contractions and sentence rhythm so the text reads more naturally. */

const STOPWORDS = new Set(('the a an and or but if then else of at by for with about into through after over between out against during without before under around among is are was were be been being have has had do does did will would shall should can could may might must i you he she it we they this that these those as to in on from not no so than too very').split(' '));

function words(text) {
  return (text.toLowerCase().match(/[a-z0-9']+/g) || []).filter(Boolean);
}

function splitSentences(text) {
  return text.replace(/\s+/g, ' ').trim()
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"“])/)
    .map(s => s.trim()).filter(Boolean);
}

function countSyllables(word) {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const groups = w.replace(/e$/, '').match(/[aeiouy]+/g);
  return Math.max(1, groups ? groups.length : 1);
}

function textStats(text) {
  const ws = words(text);
  const sentences = splitSentences(text);
  const paragraphs = text.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
  const syllables = ws.reduce((n, w) => n + countSyllables(w), 0);
  const avgSentence = sentences.length ? ws.length / sentences.length : 0;
  const flesch = ws.length && sentences.length
    ? 206.835 - 1.015 * avgSentence - 84.6 * (syllables / ws.length)
    : 0;
  const lengths = sentences.map(s => words(s).length);
  const mean = lengths.length ? lengths.reduce((a, b) => a + b, 0) / lengths.length : 0;
  const variance = lengths.length
    ? lengths.reduce((a, b) => a + (b - mean) ** 2, 0) / lengths.length : 0;
  return {
    words: ws.length,
    characters: text.length,
    sentences: sentences.length,
    paragraphs: paragraphs.length,
    avgSentenceLength: Math.round(avgSentence * 10) / 10,
    sentenceLengthSpread: Math.round(Math.sqrt(variance) * 10) / 10,
    longestSentence: lengths.length ? Math.max(...lengths) : 0,
    uniqueWordRatio: ws.length ? Math.round(new Set(ws).size / ws.length * 100) : 0,
    readingMinutes: Math.max(1, Math.round(ws.length / 200)),
    flesch: Math.round(Math.max(0, Math.min(100, flesch))),
  };
}

/* Words with their character offsets in the original text, so a match
   found on normalised words can be highlighted in place, keeping the
   writer's own capitalisation and punctuation. */
function wordTokens(text) {
  return [...text.matchAll(/[A-Za-z0-9']+/g)]
    .map(m => ({ word: m[0].toLowerCase(), start: m.index, end: m.index + m[0].length }));
}

function shingles(ws, n) {
  const set = new Set();
  for (let i = 0; i + n <= ws.length; i++) set.add(ws.slice(i, i + n).join(' '));
  return set;
}

/* Similarity of `text` against a pasted `source`: share of the text's
   5-word sequences that also appear in the source, plus the matched
   phrases themselves so the writer can see exactly what overlaps. */
function similarity(text, source) {
  const tokens = wordTokens(text);
  const a = tokens.map(t => t.word), b = words(source);
  if (a.length < 5 || b.length < 5) {
    return { percent: 0, matchedPhrases: [], matchedRanges: [], note: 'Paste at least a few sentences in both boxes.' };
  }
  const sourceShingles = shingles(b, 5);
  const mine = shingles(a, 5);
  const hits = [...mine].filter(s => sourceShingles.has(s));
  const percent = mine.size ? Math.round(hits.length / mine.size * 100) : 0;
  // Merge overlapping 5-word hits into readable phrases, recording
  // each merged passage's character range in the original text so it
  // can be highlighted where it actually sits, not just listed.
  const phrases = [];
  const matchedRanges = [];
  const hitSet = new Set(hits);
  for (let i = 0; i + 5 <= a.length; i++) {
    if (!hitSet.has(a.slice(i, i + 5).join(' '))) continue;
    let end = i + 5;
    while (end < a.length && hitSet.has(a.slice(end - 4, end + 1).join(' '))) end++;
    phrases.push(a.slice(i, end).join(' '));
    matchedRanges.push({ start: tokens[i].start, end: tokens[end - 1].end });
    i = end - 1;
  }
  return { percent, matchedPhrases: phrases.slice(0, 20), matchedRanges, note: '' };
}

/* Split `text` into plain/matched segments covering it exactly, for
   rendering the matches highlighted inside the writer's own text.
   Segments are raw text; the UI inserts them with textContent, so
   markup in the pasted text can never become live HTML. */
function highlightSegments(text, source) {
  const { matchedRanges } = similarity(text, source);
  if (!matchedRanges.length) return text ? [{ text, matched: false }] : [];
  const segments = [];
  let pos = 0;
  for (const range of matchedRanges) {
    if (range.start > pos) segments.push({ text: text.slice(pos, range.start), matched: false });
    segments.push({ text: text.slice(range.start, range.end), matched: true });
    pos = range.end;
  }
  if (pos < text.length) segments.push({ text: text.slice(pos), matched: false });
  return segments;
}

const PHRASE_SWAPS = [
  [/\bin order to\b/gi, 'to'],
  [/\bdue to the fact that\b/gi, 'because'],
  [/\ba large number of\b/gi, 'many'],
  [/\ba lot of\b/gi, 'plenty of'],
  [/\bin today's world\b/gi, 'today'],
  [/\bin the modern world\b/gi, 'today'],
  [/\bit is important to note that\b/gi, 'note that'],
  [/\bit is worth noting that\b/gi, 'note that'],
  [/\bwhen it comes to\b/gi, 'with'],
  [/\bin terms of\b/gi, 'for'],
  [/\bas a result of\b/gi, 'because of'],
  [/\bin addition to\b/gi, 'besides'],
  [/\bfor the purpose of\b/gi, 'for'],
  [/\bat this point in time\b/gi, 'now'],
  [/\bin the event that\b/gi, 'if'],
  [/\bhas the ability to\b/gi, 'can'],
  [/\bis able to\b/gi, 'can'],
  [/\bare able to\b/gi, 'can'],
];

const CONTRACTIONS = [
  [/\bdo not\b/gi, "don't"], [/\bdoes not\b/gi, "doesn't"],
  [/\bdid not\b/gi, "didn't"], [/\bcannot\b/gi, "can't"],
  [/\bcan not\b/gi, "can't"], [/\bwill not\b/gi, "won't"],
  [/\bit is\b/gi, "it's"], [/\bthat is\b/gi, "that's"],
  [/\bthere is\b/gi, "there's"], [/\byou are\b/gi, "you're"],
  [/\bwe are\b/gi, "we're"], [/\bthey are\b/gi, "they're"],
  [/\bI am\b/g, "I'm"], [/\byou will\b/gi, "you'll"],
  [/\bwe will\b/gi, "we'll"], [/\bI will\b/g, "I'll"],
  [/\bI have\b/g, "I've"], [/\bwe have\b/gi, "we've"],
  [/\bthey have\b/gi, "they've"], [/\bwould not\b/gi, "wouldn't"],
  [/\bshould not\b/gi, "shouldn't"], [/\bcould not\b/gi, "couldn't"],
  [/\bis not\b/gi, "isn't"], [/\bare not\b/gi, "aren't"],
  [/\bwas not\b/gi, "wasn't"], [/\bwere not\b/gi, "weren't"],
  [/\bhave not\b/gi, "haven't"], [/\bhas not\b/gi, "hasn't"],
];

const SYNONYMS = {
  utilize: 'use', utilise: 'use', purchase: 'buy', demonstrate: 'show',
  sufficient: 'enough', numerous: 'many', approximately: 'about',
  consequently: 'so', furthermore: 'also', moreover: 'also',
  nevertheless: 'still', however: 'but', therefore: 'so',
  additionally: 'also', initially: 'at first', finally: 'in the end',
  obtain: 'get', require: 'need', assist: 'help', attempt: 'try',
  commence: 'start', conclude: 'end', indicate: 'show', provide: 'give',
  ensure: 'make sure', significant: 'big', essential: 'key',
  crucial: 'key', vital: 'key', various: 'different', specific: 'certain',
  individuals: 'people', regarding: 'about', concerning: 'about',
  prior: 'before', subsequent: 'later', frequently: 'often',
  typically: 'usually', generally: 'usually', currently: 'now',
  recently: 'lately', extremely: 'very', highly: 'very',
  particularly: 'especially', especially: 'mostly', primarily: 'mainly',
  effectively: 'well', successfully: 'well', quickly: 'fast',
  rapidly: 'quickly', carefully: 'with care', easily: 'with ease',
  important: 'key', benefits: 'gains', advantage: 'edge',
  disadvantages: 'downsides', challenges: 'hurdles', solutions: 'fixes',
  improve: 'boost', enhance: 'boost', increase: 'raise',
  decrease: 'lower', reduce: 'cut', create: 'make', develop: 'build',
  discover: 'find', understand: 'get', consider: 'think about',
  believe: 'think', allow: 'let', enable: 'let', prevent: 'stop',
  avoid: 'skip', maintain: 'keep', achieve: 'reach', perform: 'do',
  conduct: 'run', implement: 'put in place', participate: 'take part',
};

function preserveCase(original, replacement) {
  if (original[0] === original[0].toUpperCase() && original[0] !== original[0].toLowerCase()) {
    return replacement[0].toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

function humanize(text) {
  let out = text;
  for (const [pattern, replacement] of PHRASE_SWAPS) {
    out = out.replace(pattern, m => preserveCase(m, replacement));
  }
  for (const [pattern, replacement] of CONTRACTIONS) {
    out = out.replace(pattern, m => preserveCase(m, replacement));
  }
  out = out.replace(/[A-Za-z]+/g, word => {
    const swap = SYNONYMS[word.toLowerCase()];
    return swap ? preserveCase(word, swap) : word;
  });
  // Break up very long sentences at a natural joint so the rhythm varies.
  out = splitSentences(out).map(sentence => {
    if (words(sentence).length <= 28) return sentence;
    const cut = sentence.search(/;\s|,\s+(and|but|which|while)\s/i);
    if (cut < 40) return sentence;
    const head = sentence.slice(0, cut).trim();
    let tail = sentence.slice(cut).replace(/^[,;]\s*(and\s+|but\s+)?/i, '').trim();
    tail = tail[0].toUpperCase() + tail.slice(1);
    return head + '. ' + tail;
  }).join(' ');
  return out;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { words, splitSentences, textStats, similarity, highlightSegments, humanize };
}

/* ---------- Browser UI ---------- */
if (typeof document !== 'undefined') {
  const $ = id => document.getElementById(id);
  const input = $('inputText'), source = $('sourceText'), output = $('outputText');

  function renderStats() {
    const s = textStats(input.value);
    const cards = [
      ['Words', s.words], ['Sentences', s.sentences],
      ['Avg sentence', s.avgSentenceLength + ' words'],
      ['Rhythm spread', s.sentenceLengthSpread],
      ['Unique words', s.uniqueWordRatio + '%'],
      ['Readability', s.flesch + ' / 100'],
      ['Longest sentence', s.longestSentence + ' words'],
      ['Reading time', s.readingMinutes + ' min'],
    ];
    $('stats').innerHTML = cards.map(([label, value]) =>
      `<div class="card"><span class="value">${value}</span><span class="label">${label}</span></div>`).join('');
    $('wordCount').textContent = s.words + ' words';
  }

  $('checkBtn').addEventListener('click', () => {
    const result = similarity(input.value, source.value);
    const verdict = result.percent === 0 ? 'No matching phrases found.'
      : result.percent < 15 ? 'Low overlap — a few shared phrases.'
      : result.percent < 40 ? 'Noticeable overlap — rewrite the highlighted phrases.'
      : 'High overlap — this closely follows the source.';
    $('similarity').innerHTML =
      `<div class="meter"><div class="fill" style="width:${result.percent}%"></div></div>` +
      `<p><strong>${result.percent}% similarity</strong> with the source. ${result.note || verdict}</p>` +
      (result.matchedPhrases.length
        ? '<ul>' + result.matchedPhrases.map(p => `<li>“${p}…”</li>`).join('') + '</ul>' : '');
    if (result.matchedRanges.length) {
      const label = document.createElement('p');
      label.className = 'highlight-label';
      label.textContent = 'Your text with the matched passages highlighted:';
      const preview = document.createElement('div');
      preview.className = 'highlight-preview';
      for (const segment of highlightSegments(input.value, source.value)) {
        if (segment.matched) {
          const mark = document.createElement('mark');
          mark.textContent = segment.text;
          preview.appendChild(mark);
        } else {
          preview.appendChild(document.createTextNode(segment.text));
        }
      }
      $('similarity').append(label, preview);
    }
  });

  $('humanizeBtn').addEventListener('click', () => {
    output.value = humanize(input.value);
    $('outputWrap').hidden = false;
  });

  $('copyBtn').addEventListener('click', async () => {
    await navigator.clipboard.writeText(output.value);
    $('copyBtn').textContent = 'Copied ✓';
    setTimeout(() => { $('copyBtn').textContent = 'Copy result'; }, 1500);
  });

  $('useOutputBtn').addEventListener('click', () => {
    input.value = output.value;
    renderStats();
  });

  // A highlight preview describes the exact text that was checked;
  // editing either box makes it stale, so clear the old result.
  const clearResult = () => { $('similarity').innerHTML = ''; };
  input.addEventListener('input', () => { renderStats(); clearResult(); });
  source.addEventListener('input', clearResult);
  renderStats();
}
