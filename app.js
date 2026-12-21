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

const TRANSITIONS = [
  'however', 'moreover', 'furthermore', 'therefore', 'consequently',
  'additionally', 'in addition', 'for example', 'for instance',
  'in conclusion', 'on the other hand', 'as a result', 'in contrast',
  'meanwhile', 'nevertheless', 'nonetheless', 'in fact', 'of course',
  'in other words', 'as well as', 'in summary', 'firstly', 'secondly',
  'finally', 'overall', 'specifically', 'similarly', 'likewise',
  'instead', 'otherwise', 'besides', 'indeed', 'thus', 'hence',
  'accordingly', 'subsequently',
];

const BE_VERBS = new Set(['am', 'is', 'are', 'was', 'were', 'be', 'been', 'being']);
const IRREGULAR_PARTICIPLES = new Set(('written taken given shown known seen done made built chosen driven spoken broken brought taught caught thought found held kept left lost paid sent told understood worn grown drawn thrown forgotten begun sung drunk rung stolen woken hidden beaten bitten blown eaten fallen flown frozen shaken struck swept torn woven').split(' '));

/* Writing-pattern report: the habits that make text read as robotic —
   sentences all starting the same way, transition words piled up (or
   missing), and passive constructions. Passive detection is a hint,
   not a verdict: a be-verb followed by a past participle, allowing one
   adverb in between ("was quickly taken"). */
function writingPatterns(text) {
  const sentences = splitSentences(text);
  const ws = words(text);

  const starterCounts = new Map();
  for (const sentence of sentences) {
    const first = words(sentence)[0];
    if (first) starterCounts.set(first, (starterCounts.get(first) || 0) + 1);
  }
  const repeatedStarters = [...starterCounts.entries()]
    .filter(([, count]) => count >= 2)
    .map(([word, count]) => ({
      word, count,
      share: sentences.length ? Math.round(count / sentences.length * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
    .slice(0, 5);

  const lower = ' ' + ws.join(' ') + ' ';
  const transitionHits = TRANSITIONS
    .map(phrase => ({ phrase, count: lower.split(' ' + phrase + ' ').length - 1 }))
    .filter(hit => hit.count > 0)
    .sort((a, b) => b.count - a.count || a.phrase.localeCompare(b.phrase));
  const transitionTotal = transitionHits.reduce((n, hit) => n + hit.count, 0);
  const transitions = {
    total: transitionTotal,
    per100Words: ws.length ? Math.round(transitionTotal / ws.length * 1000) / 10 : 0,
    top: transitionHits.slice(0, 5),
  };

  const passiveExamples = [];
  let passiveCount = 0;
  for (const sentence of sentences) {
    const sw = words(sentence);
    let phrase = '';
    for (let i = 0; i < sw.length && !phrase; i++) {
      if (!BE_VERBS.has(sw[i])) continue;
      let j = i + 1;
      if (j < sw.length && (sw[j].endsWith('ly') || sw[j] === 'not')) j++;
      const participle = sw[j] || '';
      if (IRREGULAR_PARTICIPLES.has(participle) ||
          (participle.length > 3 && (participle.endsWith('ed') || participle.endsWith('en')))) {
        phrase = sw.slice(i, j + 1).join(' ');
      }
    }
    if (phrase) {
      passiveCount++;
      if (passiveExamples.length < 3) passiveExamples.push({ sentence, phrase });
    }
  }
  const passive = {
    count: passiveCount,
    share: sentences.length ? Math.round(passiveCount / sentences.length * 100) : 0,
    examples: passiveExamples,
  };

  const hints = [];
  const topStarter = repeatedStarters[0];
  if (topStarter && topStarter.count >= 3 && topStarter.share >= 25) {
    hints.push(`${topStarter.share}% of sentences start with “${topStarter.word}” — vary some openers.`);
  }
  if (sentences.length >= 5 && transitions.total === 0) {
    hints.push('No transition words at all — a few (however, for example, as a result) would help the flow.');
  } else if (transitions.per100Words > 3) {
    hints.push(`Transition words are dense (${transitions.per100Words} per 100 words) — some can probably go.`);
  }
  if (passive.count >= 2 && passive.share >= 30) {
    hints.push(`${passive.share}% of sentences look passive — try naming who does the action.`);
  }

  return { sentences: sentences.length, repeatedStarters, transitions, passive, hints };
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

/* Tone options. Natural is the original humanizer: simpler wording and
   contractions. Formal runs the other way — contractions expanded and
   casual wording lifted to a professional register. Casual keeps the
   natural rewrites and relaxes them further. */
const TONES = ['natural', 'formal', 'casual'];

const EXPANSIONS = [
  [/\bcan't\b/gi, 'cannot'], [/\bwon't\b/gi, 'will not'],
  [/\bdon't\b/gi, 'do not'], [/\bdoesn't\b/gi, 'does not'],
  [/\bdidn't\b/gi, 'did not'], [/\bit's\b/gi, 'it is'],
  [/\bthat's\b/gi, 'that is'], [/\bthere's\b/gi, 'there is'],
  [/\byou're\b/gi, 'you are'], [/\bwe're\b/gi, 'we are'],
  [/\bthey're\b/gi, 'they are'], [/\bI'm\b/g, 'I am'],
  [/\byou'll\b/gi, 'you will'], [/\bwe'll\b/gi, 'we will'],
  [/\bI'll\b/g, 'I will'], [/\bI've\b/g, 'I have'],
  [/\bwe've\b/gi, 'we have'], [/\bthey've\b/gi, 'they have'],
  [/\bwouldn't\b/gi, 'would not'], [/\bshouldn't\b/gi, 'should not'],
  [/\bcouldn't\b/gi, 'could not'], [/\bisn't\b/gi, 'is not'],
  [/\baren't\b/gi, 'are not'], [/\bwasn't\b/gi, 'was not'],
  [/\bweren't\b/gi, 'were not'], [/\bhaven't\b/gi, 'have not'],
  [/\bhasn't\b/gi, 'has not'], [/\blet's\b/gi, 'let us'],
];

/* Formal keeps only the phrase simplifications that stay professional;
   the rest of PHRASE_SWAPS ("a lot of" -> "plenty of") would lower the
   register it is trying to raise. */
const FORMAL_PHRASE_SWAPS = [
  [/\bin order to\b/gi, 'to'],
  [/\bdue to the fact that\b/gi, 'because'],
  [/\ba large number of\b/gi, 'many'],
  [/\bin today's world\b/gi, 'today'],
  [/\bin the modern world\b/gi, 'today'],
  [/\bat this point in time\b/gi, 'now'],
  [/\bin the event that\b/gi, 'if'],
  [/\bhas the ability to\b/gi, 'can'],
  [/\bis able to\b/gi, 'can'],
  [/\bare able to\b/gi, 'can'],
  [/\bthanks a lot\b/gi, 'thank you very much'],
  [/\bget rid of\b/gi, 'eliminate'],
  [/\bfind out\b/gi, 'determine'],
  [/\blook into\b/gi, 'investigate'],
  [/\bcome up with\b/gi, 'develop'],
  [/\bmake sure\b/gi, 'ensure'],
  [/\ba bit\b(?!\s+of\b)/gi, 'somewhat'],
];

/* Only words whose part of speech is unambiguous: "help", "need",
   "start" and "end" are nouns as often as verbs, and swapping those
   ("get help" -> "obtain assist") would break the sentence. */
const FORMAL_SYNONYMS = {
  buy: 'purchase', get: 'obtain', many: 'numerous',
  enough: 'sufficient', big: 'significant', fast: 'quickly',
  often: 'frequently', usually: 'typically', now: 'currently',
  lately: 'recently', really: 'very', kids: 'children', kid: 'child',
  hi: 'hello', thanks: 'thank you',
};

/* Sentence openers carry register too: a formal text does not open
   with "But" or "So", and a casual one does not open with "However,". */
const FORMAL_STARTERS = [
  [/(^|[.!?]\s+)But\s+/g, (m, p) => p + 'However, '],
  [/(^|[.!?]\s+)So\s+/g, (m, p) => p + 'Therefore, '],
  [/(^|[.!?]\s+)And\s+/g, (m, p) => p + 'Additionally, '],
];

const CASUAL_STARTERS = [
  [/(^|[.!?]\s+)However,?\s+/g, (m, p) => p + 'But '],
  [/(^|[.!?]\s+)Therefore,?\s+/g, (m, p) => p + 'So '],
  [/(^|[.!?]\s+)(?:Additionally|Furthermore|Moreover),?\s+/g, (m, p) => p + 'Also '],
  [/(^|[.!?]\s+)Consequently,?\s+/g, (m, p) => p + 'So '],
];

const CASUAL_PHRASE_SWAPS = [
  [/\bin addition\b/gi, 'plus'],
  [/\bas a result\b/gi, 'so'],
  [/\bin conclusion\b/gi, 'in the end'],
  [/\bon the other hand\b/gi, 'then again'],
  [/\bfor example\b/gi, 'like'],
  [/\bfor instance\b/gi, 'like'],
  [/\bin fact\b/gi, 'actually'],
  [/\bthank you\b/gi, 'thanks'],
];

const CASUAL_SYNONYMS = {
  very: 'really', extremely: 'super', children: 'kids', child: 'kid',
  hello: 'hi', however: 'but', therefore: 'so', nevertheless: 'still',
};

function preserveCase(original, replacement) {
  if (original[0] === original[0].toUpperCase() && original[0] !== original[0].toLowerCase()) {
    return replacement[0].toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

/* Rewrite strength. Light only smooths phrases and contractions,
   leaving the writer's own word choices alone. Medium is the balanced
   rewrite (the original behaviour). Strong goes further: extra phrase
   and word swaps on top of medium, and long sentences split sooner. */
const STRENGTHS = ['light', 'medium', 'strong'];

const STRONG_PHRASE_SWAPS = [
  [/\ba wide range of\b/gi, 'all kinds of'],
  [/\ba variety of\b/gi, 'all sorts of'],
  [/\bplays an important role\b/gi, 'matters a lot'],
  [/\bplay an important role\b/gi, 'matter a lot'],
  [/\bit is clear that\b/gi, 'clearly'],
  [/\bthe fact that\b/gi, 'that'],
  [/\bin spite of the fact that\b/gi, 'even though'],
  [/\bwith regard to\b/gi, 'about'],
  [/\bin the near future\b/gi, 'soon'],
  [/\bon a daily basis\b/gi, 'daily'],
  [/\bon a regular basis\b/gi, 'regularly'],
  [/\bfor the most part\b/gi, 'mostly'],
  [/\bas soon as possible\b/gi, 'as soon as you can'],
];

const STRONG_SYNONYMS = {
  people: 'folks', thing: 'bit', things: 'stuff', good: 'great',
  bad: 'poor', happy: 'glad', difficult: 'hard', simple: 'easy',
  different: 'varied', certain: 'sure', later: 'afterwards',
};

function humanize(text, tone = 'natural', strength = 'medium') {
  if (!TONES.includes(tone)) tone = 'natural';
  if (!STRENGTHS.includes(strength)) strength = 'medium';
  let out = text;
  const applySwaps = swaps => {
    for (const [pattern, replacement] of swaps) {
      out = typeof replacement === 'function'
        ? out.replace(pattern, replacement)
        : out.replace(pattern, m => preserveCase(m, replacement));
    }
  };
  if (tone === 'formal') {
    applySwaps(FORMAL_PHRASE_SWAPS);
    applySwaps(FORMAL_STARTERS);
    applySwaps(EXPANSIONS);
  } else {
    if (tone === 'casual') { applySwaps(CASUAL_STARTERS); applySwaps(CASUAL_PHRASE_SWAPS); }
    applySwaps(PHRASE_SWAPS);
    applySwaps(CONTRACTIONS);
  }
  if (strength === 'strong' && tone !== 'formal') applySwaps(STRONG_PHRASE_SWAPS);
  const synonyms = tone === 'formal' ? FORMAL_SYNONYMS
    : tone === 'casual' ? { ...SYNONYMS, ...CASUAL_SYNONYMS }
    : SYNONYMS;
  if (strength !== 'light') {
    const table = strength === 'strong' && tone !== 'formal'
      ? { ...synonyms, ...STRONG_SYNONYMS } : synonyms;
    out = out.replace(/[A-Za-z]+/g, word => {
      const swap = table[word.toLowerCase()];
      return swap ? preserveCase(word, swap) : word;
    });
  }
  // Break up very long sentences at a natural joint so the rhythm varies.
  // Light leaves sentence structure untouched; strong splits sooner.
  if (strength === 'light') return out;
  const splitAbove = strength === 'strong' ? 20 : 28;
  out = splitSentences(out).map(sentence => {
    if (words(sentence).length <= splitAbove) return sentence;
    const cut = sentence.search(/;\s|,\s+(and|but|which|while)\s/i);
    if (cut < 40) return sentence;
    const head = sentence.slice(0, cut).trim();
    let tail = sentence.slice(cut).replace(/^[,;]\s*(and\s+|but\s+)?/i, '').trim();
    tail = tail[0].toUpperCase() + tail.slice(1);
    return head + '. ' + tail;
  }).join(' ');
  return out;
}

/* Word-level before/after diff for the rewrite: longest-common-
   subsequence over word, space and punctuation tokens, merged into
   same / removed / added runs. Concatenating the same+removed runs
   rebuilds `before` exactly, and same+added rebuilds `after`, so the
   UI can render it with textContent and never lose or invent text.
   Very long inputs fall back to a whole-text replace rather than
   building a huge LCS table. */
function diffWords(before, after) {
  const tokenize = text => text.match(/[A-Za-z0-9']+|\s+|[^A-Za-z0-9'\s]/g) || [];
  const a = tokenize(before), b = tokenize(after);
  if (!a.length && !b.length) return [];
  if (!a.length) return [{ text: after, type: 'added' }];
  if (!b.length) return [{ text: before, type: 'removed' }];
  if (a.length * b.length > 1000000) {
    return [{ text: before, type: 'removed' }, { text: after, type: 'added' }];
  }
  const dp = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1
        : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const runs = [];
  const push = (text, type) => {
    const last = runs[runs.length - 1];
    if (last && last.type === type) last.text += text;
    else runs.push({ text, type });
  };
  let i = 0, j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { push(a[i], 'same'); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { push(a[i], 'removed'); i++; }
    else { push(b[j], 'added'); j++; }
  }
  while (i < a.length) push(a[i++], 'removed');
  while (j < b.length) push(b[j++], 'added');
  return runs;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { words, splitSentences, textStats, similarity, highlightSegments, writingPatterns, humanize, diffWords, TONES, STRENGTHS };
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
    renderPatterns();
  }

  /* Built with textContent throughout: starter words and example
     sentences come from the writer's own text and must never become
     live markup. */
  function renderPatterns() {
    const box = $('patterns');
    box.textContent = '';
    const report = writingPatterns(input.value);
    if (!report.sentences) {
      const empty = document.createElement('p');
      empty.className = 'muted';
      empty.textContent = 'Start writing above and this report will flag repeated sentence starters, transition-word density and passive-voice hints.';
      box.appendChild(empty);
      return;
    }
    const section = (title, lines) => {
      const h = document.createElement('h3');
      h.textContent = title;
      box.appendChild(h);
      const ul = document.createElement('ul');
      ul.className = 'pattern-list';
      for (const line of lines) {
        const li = document.createElement('li');
        li.textContent = line;
        ul.appendChild(li);
      }
      box.appendChild(ul);
    };
    section('Repeated sentence starters', report.repeatedStarters.length
      ? report.repeatedStarters.map(s => `“${s.word}” opens ${s.count} of ${report.sentences} sentences (${s.share}%)`)
      : ['No starter repeats — openers are varied.']);
    section('Transition words', [
      `${report.transitions.total} found (${report.transitions.per100Words} per 100 words)` +
        (report.transitions.top.length
          ? ': ' + report.transitions.top.map(t => `${t.phrase} ×${t.count}`).join(', ')
          : ''),
    ]);
    section('Passive-voice hints', report.passive.count
      ? [`${report.passive.count} of ${report.sentences} sentences (${report.passive.share}%) look passive, e.g. “${report.passive.examples[0].phrase}” in: ${report.passive.examples[0].sentence}`]
      : ['No passive constructions spotted.']);
    if (report.hints.length) section('Worth fixing', report.hints);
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

  const selectedTone = () =>
    document.querySelector('input[name="tone"]:checked')?.value || 'natural';
  const selectedStrength = () =>
    document.querySelector('input[name="strength"]:checked')?.value || 'medium';

  /* Before/after diff, built with textContent so the writer's text
     can never become live markup. */
  function renderDiff(before, after) {
    const box = $('diffView');
    box.textContent = '';
    const runs = diffWords(before, after);
    const changed = runs.filter(r => r.type !== 'same');
    const summary = document.createElement('p');
    summary.className = 'muted';
    summary.textContent = changed.length
      ? 'What changed — removed wording is struck through, new wording is highlighted:'
      : 'No changes at this strength — try medium or strong.';
    box.appendChild(summary);
    if (!changed.length) return;
    const view = document.createElement('div');
    view.className = 'diff-preview';
    for (const run of runs) {
      if (run.type === 'same') {
        view.appendChild(document.createTextNode(run.text));
      } else {
        const el = document.createElement(run.type === 'removed' ? 'del' : 'ins');
        el.textContent = run.text;
        view.appendChild(el);
      }
    }
    box.appendChild(view);
  }

  function runHumanize() {
    const tone = selectedTone(), strength = selectedStrength();
    output.value = humanize(input.value, tone, strength);
    $('outputLabel').textContent = `Humanized result (${tone}, ${strength})`;
    $('outputWrap').hidden = false;
    renderDiff(input.value, output.value);
  }

  $('humanizeBtn').addEventListener('click', runHumanize);

  // Switching tone or strength after a result is on screen re-runs it,
  // so the registers and strengths can be compared without re-clicking.
  for (const radio of document.querySelectorAll('input[name="tone"], input[name="strength"]')) {
    radio.addEventListener('change', () => {
      if (!$('outputWrap').hidden) runHumanize();
    });
  }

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
