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
    charactersNoSpaces: text.replace(/\s/g, '').length,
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

/* Live count label for the editor headers: words plus characters
   with and without spaces, since essays and abstracts often carry
   a character limit as well as a word limit. */
function countLabel(text) {
  const s = textStats(text);
  const plural = (n, unit) => `${n.toLocaleString('en-GB')} ${unit}${n === 1 ? '' : 's'}`;
  return `${plural(s.words, 'word')} \u00b7 ${plural(s.characters, 'character')} (${s.charactersNoSpaces.toLocaleString('en-GB')} without spaces)`;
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

/* Compare `text` against several pasted sources at once. Each source
   gets its own score (the same 5-word overlap measure as similarity),
   and the overall score is the share of the text's 5-word sequences
   matched by ANY source — a union, not a sum, so a phrase copied
   into two sources is never counted twice and the total stays
   within 0–100. Sources may be plain strings or { name, text };
   blank sources are skipped, and unnamed ones are numbered in the
   order given. matchedRanges is the merged union across sources,
   for highlighting every matched passage once. */
function compareSources(text, sources) {
  const list = (sources || [])
    .map((s, i) => typeof s === 'string'
      ? { name: `Source ${i + 1}`, text: s }
      : { name: (s.name || '').trim() || `Source ${i + 1}`, text: s.text || '' })
    .filter(s => s.text.trim());
  const a = words(text);
  if (a.length < 5 || !list.length) {
    return {
      percent: 0, sources: [], matchedRanges: [],
      note: list.length
        ? 'Paste at least a few sentences in your text.'
        : 'Paste at least one source to compare against.',
    };
  }
  const mine = shingles(a, 5);
  const matchedAnywhere = new Set();
  const perSource = list.map(s => {
    const result = similarity(text, s.text);
    const sourceShingles = shingles(words(s.text), 5);
    for (const shingle of mine) {
      if (sourceShingles.has(shingle)) matchedAnywhere.add(shingle);
    }
    return {
      name: s.name,
      percent: result.percent,
      matchedPhrases: result.matchedPhrases,
      matchedRanges: result.matchedRanges,
      note: result.note,
      sourceWords: words(s.text).length,
    };
  });
  const percent = mine.size ? Math.round(matchedAnywhere.size / mine.size * 100) : 0;
  // Merge the per-source ranges into one union so a passage matched
  // by two sources is highlighted once, not nested twice.
  const ranges = perSource.flatMap(s => s.matchedRanges)
    .sort((x, y) => x.start - y.start);
  const matchedRanges = [];
  for (const range of ranges) {
    const last = matchedRanges[matchedRanges.length - 1];
    if (last && range.start <= last.end) last.end = Math.max(last.end, range.end);
    else matchedRanges.push({ ...range });
  }
  return { percent, sources: perSource, matchedRanges, note: '' };
}

/* Split `text` into plain/matched segments covering it exactly, for
   rendering the matches highlighted inside the writer's own text.
   `source` may be one pasted source or an array of them (strings or
   { name, text }), in which case passages matched by any source are
   highlighted. Segments are raw text; the UI inserts them with
   textContent, so markup in the pasted text can never become live
   HTML. */
function highlightSegments(text, source) {
  const { matchedRanges } = Array.isArray(source)
    ? compareSources(text, source)
    : similarity(text, source);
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

/* Plain-language reading of an overall similarity percentage, shared
   by the on-screen result and the exported report so the two can
   never disagree. */
function similarityVerdict(percent) {
  return percent === 0 ? 'No matching phrases found.'
    : percent < 15 ? 'Low overlap — a few shared phrases.'
    : percent < 40 ? 'Noticeable overlap — rewrite the highlighted phrases.'
    : 'High overlap — this closely follows the sources.';
}

/* Escape the characters that would let a pasted source name or phrase
   turn into live Markdown structure in the exported report. */
function escapeMarkdown(text) {
  return String(text).replace(/([\\`*_[\]<>#|])/g, '\\$1').replace(/\s+/g, ' ').trim();
}

function reportDateParts(date) {
  const pad = n => String(n).padStart(2, '0');
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return { day, stamp: `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}` };
}

/* Filename for a downloaded humanized result, stamped with the day
   and the tone/strength that produced it so saved drafts stay
   distinguishable. Unknown values fall back to the defaults rather
   than leaking arbitrary text into a filename. */
function humanizedFilename(tone, strength, date = new Date()) {
  const safeTone = ['natural', 'formal', 'casual'].includes(tone) ? tone : 'natural';
  const safeStrength = ['light', 'medium', 'strong'].includes(strength) ? strength : 'medium';
  return `humanized-${safeTone}-${safeStrength}-${reportDateParts(date).day}.txt`;
}

/* Build the exportable originality report from a compareSources()
   result and the exact text that was checked. Everything in it is
   data the check actually computed — overall and per-source scores,
   matched phrases, the matched passages in the writer's own wording,
   word counts — plus the method note, so the report can never be
   mistaken for a web-wide search. Returns the report as Markdown,
   as plain text, and as a short copyable summary. */
function buildOriginalityReport(checkedText, result, date = new Date()) {
  const stats = textStats(checkedText);
  const { day, stamp } = reportDateParts(date);
  const verdict = result.note || similarityVerdict(result.percent);
  const passages = (result.matchedRanges || [])
    .map(range => checkedText.slice(range.start, range.end).replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const method = 'Method: share of your text\'s 5-word phrases that also appear in each pasted source; the overall score counts a phrase matched by several sources once. This compares against the sources listed below only — it is not a search against the whole web.';

  const summaryLines = [
    `Originality report — ${stamp}`,
    `Overall similarity: ${result.percent}% across ${result.sources.length} source${result.sources.length === 1 ? '' : 's'} (${stats.words} words checked). ${verdict}`,
    ...result.sources.map(s =>
      `- ${s.name}: ${s.percent}% similarity (${s.sourceWords} source words, ${s.matchedPhrases.length} matched phrase${s.matchedPhrases.length === 1 ? '' : 's'})`),
    method,
  ];

  const sourceSections = result.sources.map(s => ({
    head: `${s.name} — ${s.percent}% similarity (${s.sourceWords} words)`,
    note: s.note || (s.matchedPhrases.length ? '' : 'No matching phrases with this source.'),
    phrases: s.note ? [] : s.matchedPhrases,
  }));

  // similarity() lists at most 20 matched phrases per source; say so
  // when a list actually hit that cap rather than implying completeness.
  const phraseCapNote = result.sources.some(s => s.matchedPhrases.length >= 20)
    ? 'Phrase lists show up to 20 matched phrases per source.'
    : '';

  const markdown = [
    '# Originality report',
    '',
    `- **Date:** ${stamp}`,
    `- **Your text:** ${stats.words} words, ${stats.sentences} sentence${stats.sentences === 1 ? '' : 's'}`,
    `- **Overall similarity:** ${result.percent}% across ${result.sources.length} source${result.sources.length === 1 ? '' : 's'}`,
    `- **Verdict:** ${verdict}`,
    '',
    `_${method}_`,
    '',
    '## Per-source scores',
    '',
    ...sourceSections.flatMap(({ head, note, phrases }) => [
      `### ${escapeMarkdown(head)}`,
      '',
      ...(phrases.length
        ? phrases.map(phrase => `- “${escapeMarkdown(phrase)}…”`)
        : [note]),
      '',
    ]),
    ...(phraseCapNote ? [phraseCapNote, ''] : []),
    '## Matched passages in your text',
    '',
    ...(passages.length
      ? passages.map(passage => `- “${escapeMarkdown(passage)}”`)
      : ['No matched passages.']),
    '',
    '## Your text as checked',
    '',
    checkedText.trim(),
    '',
  ].join('\n');

  const plain = [
    'Originality report',
    '==================',
    '',
    `Date: ${stamp}`,
    `Your text: ${stats.words} words, ${stats.sentences} sentence${stats.sentences === 1 ? '' : 's'}`,
    `Overall similarity: ${result.percent}% across ${result.sources.length} source${result.sources.length === 1 ? '' : 's'}`,
    `Verdict: ${verdict}`,
    '',
    method,
    '',
    'Per-source scores',
    '-----------------',
    '',
    ...sourceSections.flatMap(({ head, note, phrases }) => [
      head,
      ...(phrases.length ? phrases.map(phrase => `- “${phrase}…”`) : [note]),
      '',
    ]),
    ...(phraseCapNote ? [phraseCapNote, ''] : []),
    'Matched passages in your text',
    '-----------------------------',
    '',
    ...(passages.length
      ? passages.map(passage => `- “${passage}”`)
      : ['No matched passages.']),
    '',
    'Your text as checked',
    '--------------------',
    '',
    checkedText.trim(),
    '',
  ].join('\n');

  return {
    markdown,
    text: plain,
    summary: summaryLines.join('\n'),
    filenameBase: `originality-report-${day}`,
  };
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

  /* Overused content words: the same meaningful word (stopwords and
     short words excluded) turning up again and again flattens the
     writing even when sentence openers vary. */
  const wordCounts = new Map();
  for (const word of ws) {
    if (word.length < 4 || STOPWORDS.has(word)) continue;
    wordCounts.set(word, (wordCounts.get(word) || 0) + 1);
  }
  const overusedWords = [...wordCounts.entries()]
    .filter(([, count]) => count >= 3)
    .map(([word, count]) => ({
      word, count,
      share: ws.length ? Math.round(count / ws.length * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
    .slice(0, 5);

  const hints = [];
  const topWord = overusedWords[0];
  if (topWord && topWord.count >= 4 && topWord.share > 2) {
    hints.push(`\u201c${topWord.word}\u201d appears ${topWord.count} times (${topWord.share}% of all words) \u2014 a synonym or pronoun would lighten it.`);
  }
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

  return { sentences: sentences.length, repeatedStarters, transitions, passive, overusedWords, hints };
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
  // Preposition-heavy phrases that pad a sentence out.
  [/\bin spite of\b/gi, 'despite'],
  [/\bregardless of\b/gi, 'no matter'],
  [/\bwith respect to\b/gi, 'about'],
  [/\bin relation to\b/gi, 'about'],
  [/\bwith reference to\b/gi, 'about'],
  [/\bin light of\b/gi, 'given'],
  [/\bin view of\b/gi, 'given'],
  [/\bowing to\b/gi, 'because of'],
  [/\bon account of\b/gi, 'because of'],
  [/\bin the case of\b/gi, 'for'],
  [/\bwith the exception of\b/gi, 'except for'],
  [/\bin close proximity to\b/gi, 'near'],
  [/\bin the vicinity of\b/gi, 'near'],
  [/\bin contrast to\b/gi, 'unlike'],
  [/\bin comparison (?:with|to)\b/gi, 'compared with'],
  [/\bin accordance with\b/gi, 'following'],
  [/\bin favou?r of\b/gi, 'for'],
  [/\bon behalf of\b/gi, 'for'],
  [/\bin the absence of\b/gi, 'without'],
  // Time phrases.
  [/\bin the long run\b/gi, 'over time'],
  [/\bin the short term\b/gi, 'for now'],
  [/\bfor the time being\b/gi, 'for now'],
  [/\bin the meantime\b/gi, 'meanwhile'],
  [/\bas of now\b/gi, 'now'],
  [/\bat the present time\b/gi, 'now'],
  [/\bin advance of\b/gi, 'before'],
  [/\bin advance\b/gi, 'beforehand'],
  [/\bprior to\b/gi, 'before'],
  [/\bsubsequent to\b/gi, 'after'],
  // Quantity phrases. Longer forms first, so "a small number of"
  // is not caught by the shorter "a number of" below it.
  [/\ba wide variety of\b/gi, 'many kinds of'],
  [/\bthe majority of\b/gi, 'most'],
  [/\ba small number of\b/gi, 'a few'],
  [/\ba large amount of\b/gi, 'lots of'],
  [/\ba great deal of\b/gi, 'lots of'],
  [/\ba number of\b/gi, 'several'],
  [/\bin a timely manner\b/gi, 'on time'],
  // Verb phrases where one plain verb does the whole job. Each
  // tense is listed so the replacement keeps the grammar intact.
  [/\bmake a decision\b/gi, 'decide'],
  [/\bmakes a decision\b/gi, 'decides'],
  [/\bmade a decision\b/gi, 'decided'],
  [/\bmaking a decision\b/gi, 'deciding'],
  [/\bmake decisions\b/gi, 'decide'],
  [/\btake into account\b/gi, 'consider'],
  [/\btakes into account\b/gi, 'considers'],
  [/\btook into account\b/gi, 'considered'],
  [/\btaken into account\b/gi, 'considered'],
  [/\btaking into account\b/gi, 'considering'],
  [/\bgive rise to\b/gi, 'cause'],
  [/\bgives rise to\b/gi, 'causes'],
  [/\bgave rise to\b/gi, 'caused'],
  [/\bgiven rise to\b/gi, 'caused'],
  [/\bgiving rise to\b/gi, 'causing'],
  [/\bhave an impact on\b/gi, 'affect'],
  [/\bhas an impact on\b/gi, 'affects'],
  [/\bhad an impact on\b/gi, 'affected'],
  [/\bhaving an impact on\b/gi, 'affecting'],
  [/\bhave a tendency to\b/gi, 'tend to'],
  [/\bhas a tendency to\b/gi, 'tends to'],
  [/\bhad a tendency to\b/gi, 'tended to'],
  [/\bis aware of\b/gi, 'knows about'],
  [/\bare aware of\b/gi, 'know about'],
  [/\bwas aware of\b/gi, 'knew about'],
  [/\bwere aware of\b/gi, 'knew about'],
  [/\bconsists of\b/gi, 'is made up of'],
  [/\bconsist of\b/gi, 'are made up of'],
  [/\bconsisted of\b/gi, 'was made up of'],
  [/\bconsisting of\b/gi, 'being made up of'],
  [/\btake advantage of\b/gi, 'use'],
  [/\btakes advantage of\b/gi, 'uses'],
  [/\btook advantage of\b/gi, 'used'],
  [/\btaken advantage of\b/gi, 'used'],
  [/\btaking advantage of\b/gi, 'using'],
  [/\bmake use of\b/gi, 'use'],
  [/\bmakes use of\b/gi, 'uses'],
  [/\bmade use of\b/gi, 'used'],
  [/\bmaking use of\b/gi, 'using'],
  [/\bget in touch with\b/gi, 'contact'],
  [/\bgets in touch with\b/gi, 'contacts'],
  [/\bgot in touch with\b/gi, 'contacted'],
  [/\bgetting in touch with\b/gi, 'contacting'],
  [/\breach out to\b/gi, 'contact'],
  [/\breaches out to\b/gi, 'contacts'],
  [/\breached out to\b/gi, 'contacted'],
  [/\breaching out to\b/gi, 'contacting'],
  [/\bcome up with\b/gi, 'think of'],
  [/\bcomes up with\b/gi, 'thinks of'],
  [/\bcame up with\b/gi, 'thought of'],
  [/\bcoming up with\b/gi, 'thinking of'],
  [/\bfind out\b/gi, 'learn'],
  [/\bfinds out\b/gi, 'learns'],
  [/\bfound out\b/gi, 'learned'],
  [/\bfinding out\b/gi, 'learning'],
  [/\blook into\b/gi, 'check'],
  [/\blooks into\b/gi, 'checks'],
  [/\blooked into\b/gi, 'checked'],
  [/\blooking into\b/gi, 'checking'],
  [/\bget rid of\b/gi, 'remove'],
  [/\bgets rid of\b/gi, 'removes'],
  [/\bgot rid of\b/gi, 'removed'],
  [/\bgetting rid of\b/gi, 'removing'],
  [/\bcarry out\b/gi, 'do'],
  [/\bcarries out\b/gi, 'does'],
  [/\bcarried out\b/gi, 'did'],
  [/\bcarrying out\b/gi, 'doing'],
  [/\bbring about\b/gi, 'cause'],
  [/\bbrings about\b/gi, 'causes'],
  [/\bbrought about\b/gi, 'caused'],
  [/\bbringing about\b/gi, 'causing'],
  [/\bresult in\b/gi, 'lead to'],
  [/\bresults in\b/gi, 'leads to'],
  [/\bresulted in\b/gi, 'led to'],
  [/\bresulting in\b/gi, 'leading to'],
  [/\bgive up\b/gi, 'quit'],
  [/\bgives up\b/gi, 'quits'],
  [/\bgave up\b/gi, 'quit'],
  [/\bgiven up\b/gi, 'quit'],
  [/\bgiving up\b/gi, 'quitting'],
  [/\bpoint out\b/gi, 'note'],
  [/\bpoints out\b/gi, 'notes'],
  [/\bpointed out\b/gi, 'noted'],
  [/\bpointing out\b/gi, 'noting'],
  [/\bdispose of\b/gi, 'throw away'],
  [/\bdisposes of\b/gi, 'throws away'],
  [/\bdisposed of\b/gi, 'threw away'],
  [/\bdisposing of\b/gi, 'throwing away'],
  [/\bbear in mind\b/gi, 'remember'],
  [/\bbears in mind\b/gi, 'remembers'],
  [/\bkeep in mind\b/gi, 'remember'],
  [/\bkeeps in mind\b/gi, 'remembers'],
  [/\bkept in mind\b/gi, 'remembered'],
  [/\bkeeping in mind\b/gi, 'remembering'],
  // Stock phrases that say little.
  [/\bit is possible that\b/gi, 'maybe'],
  [/\bthere is a possibility that\b/gi, 'maybe'],
  [/\bneedless to say\b/gi, 'of course'],
  [/\bas a matter of fact\b/gi, 'actually'],
  [/\bin actual fact\b/gi, 'actually'],
  [/\ball things considered\b/gi, 'overall'],
  [/\bfirst and foremost\b/gi, 'first'],
  [/\blast but not least\b/gi, 'last'],
  [/\bat the end of the day\b/gi, 'in the end'],
  [/\bwhen all is said and done\b/gi, 'in the end'],
  [/\bin a nutshell\b/gi, 'in short'],
  [/\bto sum up\b/gi, 'in short'],
  [/\bin summary\b/gi, 'in short'],
  [/\bin conclusion\b/gi, 'in short'],
  [/\bin other words\b/gi, 'put simply'],
  [/\bin addition\b/gi, 'also'],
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
  // More verbs.
  acquire: 'get', attain: 'reach', terminate: 'end', initiate: 'start',
  construct: 'build', manufacture: 'make', examine: 'check',
  investigate: 'look into', analyse: 'study', analyze: 'study',
  determine: 'find out', identify: 'find', recommend: 'suggest',
  inform: 'tell', notify: 'tell', respond: 'reply', enquire: 'ask',
  inquire: 'ask', endeavour: 'try', endeavor: 'try', desire: 'want',
  necessitate: 'need', permit: 'allow', prohibit: 'ban', forbid: 'ban',
  hinder: 'slow', facilitate: 'help', comprise: 'include',
  signify: 'mean', denote: 'mean', imply: 'suggest', illustrate: 'show',
  reveal: 'show', conceal: 'hide', emphasise: 'stress',
  emphasize: 'stress', concentrate: 'focus', contemplate: 'think about',
  ponder: 'think about', evaluate: 'check', assess: 'check',
  calculate: 'work out', select: 'pick', elect: 'choose',
  appoint: 'name', gain: 'get', receive: 'get', gather: 'collect',
  supply: 'give', distribute: 'hand out', allocate: 'assign',
  relocate: 'move', depart: 'leave', exit: 'leave', confront: 'face',
  overcome: 'get past', complete: 'finish', finalise: 'finish',
  finalize: 'finish', expand: 'grow', diminish: 'shrink',
  upgrade: 'update', modify: 'change', alter: 'change',
  transform: 'change', convert: 'change', preserve: 'keep',
  safeguard: 'protect', demolish: 'tear down', harm: 'hurt',
  injure: 'hurt', eliminate: 'remove', eradicate: 'wipe out',
  discard: 'throw away', abandon: 'leave', neglect: 'ignore',
  flee: 'run away', pursue: 'chase', capture: 'catch', seize: 'grab',
  retain: 'keep', possess: 'have', exclude: 'leave out',
  omit: 'leave out', insert: 'put in', extract: 'take out',
  combine: 'join', divide: 'split', unite: 'join', converse: 'talk',
  discuss: 'talk about', persuade: 'convince', motivate: 'inspire',
  influence: 'affect',
  // More adjectives.
  innumerable: 'countless', substantial: 'big', prominent: 'well-known',
  renowned: 'famous', celebrated: 'famous', difficult: 'hard',
  challenging: 'hard', complex: 'complicated',
  straightforward: 'simple', effortless: 'easy', convenient: 'handy',
  beneficial: 'helpful', detrimental: 'harmful', hazardous: 'dangerous',
  accurate: 'right', precise: 'exact', incorrect: 'wrong',
  erroneous: 'wrong', appropriate: 'suitable', adequate: 'enough',
  insufficient: 'not enough', abundant: 'plentiful', scarce: 'rare',
  temporary: 'short-term', contemporary: 'modern', previous: 'earlier',
  initial: 'first', primary: 'main', optimal: 'best', optimum: 'best',
  excellent: 'great', superb: 'great', splendid: 'great',
  terrible: 'awful', dreadful: 'awful', atrocious: 'awful',
  pleasant: 'nice', enjoyable: 'fun', delightful: 'lovely',
  hideous: 'ugly', enormous: 'huge', immense: 'huge', gigantic: 'huge',
  tremendous: 'huge', minuscule: 'tiny', comprehensive: 'complete',
  rural: 'country', urban: 'city', metropolitan: 'city',
  agricultural: 'farming', collective: 'group', mutual: 'shared',
  reciprocal: 'shared', autonomous: 'independent', mandatory: 'required',
  compulsory: 'required', obligatory: 'required', necessary: 'needed',
  obvious: 'clear', evident: 'clear', apparent: 'clear',
  ambiguous: 'unclear', capable: 'able', competent: 'good',
  talented: 'gifted', intelligent: 'smart', inquisitive: 'curious',
  enthusiastic: 'keen', reluctant: 'unwilling', furious: 'angry',
  enraged: 'angry', irritated: 'annoyed', delighted: 'pleased',
  thrilled: 'excited', ecstatic: 'overjoyed', miserable: 'unhappy',
  cheerful: 'happy', joyful: 'happy', grateful: 'thankful',
  astonished: 'amazed', puzzled: 'confused', bewildered: 'confused',
  exhausted: 'very tired', fatigued: 'tired', weary: 'tired',
  injured: 'hurt', wealthy: 'rich', affluent: 'rich',
  expensive: 'pricey', costly: 'pricey', inexpensive: 'cheap',
  worthless: 'useless', powerful: 'strong', mighty: 'strong',
  potent: 'strong', feeble: 'weak', fragile: 'delicate',
  sturdy: 'strong', robust: 'strong', durable: 'tough', rigid: 'stiff',
  rapid: 'fast', swift: 'fast', speedy: 'fast', gradual: 'slow',
  abrupt: 'sudden', severe: 'serious', nutritious: 'healthy',
  wholesome: 'healthy', delicious: 'tasty', flavourful: 'tasty',
  flavorful: 'tasty',
  // More adverbs.
  nonetheless: 'still', regardless: 'anyway', thus: 'so', hence: 'so',
  subsequently: 'later', eventually: 'in the end',
  ultimately: 'in the end', originally: 'at first', previously: 'before',
  formerly: 'before', immediately: 'right away', instantly: 'right away',
  promptly: 'quickly', swiftly: 'quickly', gradually: 'slowly',
  occasionally: 'sometimes', rarely: 'hardly ever',
  seldom: 'hardly ever', normally: 'usually', ordinarily: 'usually',
  principally: 'mainly', chiefly: 'mainly', largely: 'mostly',
  predominantly: 'mostly', entirely: 'completely', wholly: 'fully',
  partially: 'partly', nearly: 'almost', precisely: 'exactly',
  cautiously: 'carefully', effortlessly: 'easily',
  certainly: 'definitely', undoubtedly: 'definitely', possibly: 'maybe',
  perhaps: 'maybe', obviously: 'clearly', evidently: 'clearly',
  essentially: 'basically', fundamentally: 'basically',
  fortunately: 'luckily', unfortunately: 'sadly', slightly: 'a bit',
  somewhat: 'a bit',
  // More nouns.
  persons: 'people', inhabitants: 'people', assistance: 'help',
  guidance: 'advice', perspective: 'view', viewpoint: 'view',
  region: 'area', zone: 'area', district: 'area', vicinity: 'area',
  journey: 'trip', voyage: 'trip', automobile: 'car', residence: 'home',
  dwelling: 'home', possessions: 'belongings', salary: 'pay',
  wages: 'pay', expenditure: 'spending', merchandise: 'goods',
  strategy: 'plan', procedure: 'process', obstacle: 'hurdle',
  obstacles: 'hurdles', drawback: 'downside', drawbacks: 'downsides',
  opportunity: 'chance', probability: 'chance', hazard: 'danger',
  disease: 'illness', medication: 'medicine', occupation: 'job',
  profession: 'job', task: 'job', obligation: 'duty',
  requirement: 'need', requirements: 'needs', necessity: 'need',
  outcome: 'result', consequence: 'result', aspect: 'side',
  characteristic: 'trait', quantity: 'amount', portion: 'part',
  segment: 'part', component: 'part', category: 'group',
  diversity: 'variety', majority: 'most', instance: 'example',
  scenario: 'situation', circumstance: 'situation',
  circumstances: 'situations', occurrence: 'event', incident: 'event',
  duration: 'length', interval: 'gap', era: 'age', epoch: 'age',
  origin: 'source', boundary: 'edge', restriction: 'limit',
  constraint: 'limit', liberty: 'freedom', regulation: 'rule',
  legislation: 'law', response: 'reply', enquiry: 'question',
  inquiry: 'question', query: 'question', dialogue: 'conversation',
  dialog: 'conversation', declaration: 'statement', dispute: 'argument',
  concept: 'idea', notion: 'idea', hypothesis: 'theory',
  criterion: 'standard', criteria: 'standards', findings: 'results',
  achievement: 'success', transformation: 'change', transition: 'change',
  variation: 'difference', distinction: 'difference', author: 'writer',
  protagonist: 'main character', photograph: 'photo', film: 'movie',
  melody: 'tune', celebrity: 'star', cuisine: 'food', beverage: 'drink',
  // Verb forms of the dictionary above, so "utilized" and
  // "purchasing" rewrite too, not just the base form.
  utilised: 'used', utilized: 'used', purchased: 'bought',
  demonstrated: 'showed', obtained: 'got', required: 'needed',
  assisted: 'helped', attempted: 'tried', commenced: 'started',
  concluded: 'ended', indicated: 'showed', ensured: 'made sure',
  increased: 'raised', decreased: 'lowered', reduced: 'cut',
  improved: 'boosted', enhanced: 'boosted', created: 'made',
  discovered: 'found', prevented: 'stopped', maintained: 'kept',
  achieved: 'reached', performed: 'did', conducted: 'ran',
  participated: 'took part',
  utilising: 'using', utilizing: 'using', purchasing: 'buying',
  demonstrating: 'showing', obtaining: 'getting', requiring: 'needing',
  assisting: 'helping', attempting: 'trying', indicating: 'showing',
  providing: 'giving', ensuring: 'making sure', improving: 'boosting',
  enhancing: 'boosting', increasing: 'raising', decreasing: 'lowering',
  reducing: 'cutting', creating: 'making', discovering: 'finding',
  considering: 'thinking about', allowing: 'letting', enabling: 'letting',
  preventing: 'stopping', maintaining: 'keeping', achieving: 'reaching',
  performing: 'doing', conducting: 'running',
  participating: 'taking part',
  utilises: 'uses', utilizes: 'uses', purchases: 'buys',
  demonstrates: 'shows', obtains: 'gets', requires: 'needs',
  assists: 'helps', attempts: 'tries', indicates: 'shows',
  provides: 'gives', ensures: 'makes sure', improves: 'boosts',
  enhances: 'boosts', increases: 'raises', decreases: 'lowers',
  reduces: 'cuts', creates: 'makes', discovers: 'finds',
  considers: 'thinks about', allows: 'lets', enables: 'lets',
  prevents: 'stops', maintains: 'keeps', achieves: 'reaches',
  performs: 'does', conducts: 'runs', participates: 'takes part',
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
  [/\ba bit of\b/gi, 'a small amount of'],
  [/\ba lot of\b/gi, 'a large amount of'],
  [/\blots of\b/gi, 'a large amount of'],
  [/\bget in touch with\b/gi, 'contact'],
  [/\breach out to\b/gi, 'contact'],
  [/\bgonna\b/gi, 'going to'],
  [/\bwanna\b/gi, 'want to'],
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
  also: 'additionally', maybe: 'perhaps', very: 'extremely',
  bad: 'poor', easy: 'straightforward', important: 'significant',
  main: 'primary', want: 'desire', check: 'examine', choose: 'select',
  idea: 'concept', photo: 'photograph', movie: 'film', yeah: 'yes',
  yep: 'yes', nope: 'no', kinda: 'somewhat', job: 'position',
  thing: 'item', things: 'items', mom: 'mother', dad: 'father',
  grandma: 'grandmother', grandpa: 'grandfather', info: 'information',
  phone: 'telephone', fridge: 'refrigerator',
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
  [/\ba large number of\b/gi, 'loads of'],
  [/\ba lot of\b/gi, 'loads of'],
  [/\blots of\b/gi, 'loads of'],
  [/\bplenty of\b/gi, 'loads of'],
  [/\bin the near future\b/gi, 'soon'],
  [/\bin other words\b/gi, 'basically'],
];

const CASUAL_SYNONYMS = {
  very: 'really', extremely: 'super', children: 'kids', child: 'kid',
  hello: 'hi', however: 'but', therefore: 'so', nevertheless: 'still',
  perhaps: 'maybe', certainly: 'definitely', mother: 'mom',
  father: 'dad', grandmother: 'grandma', grandfather: 'grandpa',
  photograph: 'photo', automobile: 'car', residence: 'home',
  information: 'info', advertisement: 'ad', telephone: 'phone',
  refrigerator: 'fridge', bicycle: 'bike', examination: 'exam',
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
  [/\bin the final analysis\b/gi, 'in the end'],
  [/\bby and large\b/gi, 'mostly'],
  [/\bfor all intents and purposes\b/gi, 'basically'],
  [/\bin this day and age\b/gi, 'today'],
  [/\beach and every\b/gi, 'every'],
];

const STRONG_SYNONYMS = {
  people: 'folks', thing: 'bit', things: 'stuff', good: 'great',
  bad: 'poor', happy: 'glad', difficult: 'hard', simple: 'easy',
  different: 'varied', certain: 'sure', later: 'afterwards',
  large: 'huge', small: 'tiny', quick: 'fast', tired: 'worn out',
  beautiful: 'gorgeous', smart: 'bright', rich: 'well-off',
};

/* Sentence restructuring: the rhythm half of humanizing. Short, choppy
   sentences are merged with a connector that matches how the second
   sentence relates to the first, and sentences that keep opening with
   the same word get a varied opener. Both moves are conservative —
   questions, exclamations, quoted speech and sentences starting with
   a word that might be a proper name are left exactly as written, so
   restructuring can never mangle meaning or capitalisation. */

/* First words that are safe to lowercase when a sentence becomes the
   second half of a merged one ("... , and the door opened"). Anything
   else might be a proper name, so those sentences are not merged. */
const SAFE_LOWER_STARTERS = new Set(('the a an this that these those it they he she we you there here my his her its their our your one two three many most some all each every no any both such what which who when where why how as in on at for with by from to of after before during over under between through about into against without within upon per via if because although though while since unless until so but and or yet nor also however therefore thus hence consequently meanwhile instead otherwise nevertheless still then now today yesterday tomorrow often usually sometimes always never rarely recently finally first second next later soon').split(' '));

/* Openers that signal a new step in the argument; merging across one
   would blur the structure, so these always start a fresh sentence. */
const NO_MERGE_STARTERS = /^(for example|for instance|in conclusion|in short|in summary|firstly|secondly|thirdly|finally|lastly|in other words|on the other hand|in contrast|as a result)\b/i;

function firstWord(sentence) {
  return (words(sentence)[0] || '');
}

function lowerFirst(sentence) {
  // "I" stays capital even mid-sentence.
  if (/^I\b/.test(sentence)) return sentence;
  return sentence.replace(/^[A-Za-z]+/, w => w.toLowerCase());
}

/* Decide how `next` joins onto the sentence before it. Returns
   { joiner, rest } or null when merging would be unsafe. A leading
   transition word is folded into the connector ("However, ..." joins
   with ", but ..."); formal tone keeps the transition after a
   semicolon instead of dropping to "but"/"so". */
function mergeJoiner(prev, next, tone) {
  const body = next.replace(/\.\s*$/, '');
  const transition = body.match(/^(however|therefore|thus|hence|consequently|also|additionally|furthermore|moreover|meanwhile|instead|otherwise|but|so|and)\b,?\s+/i);
  if (transition) {
    const word = transition[1].toLowerCase();
    const rest = body.slice(transition[0].length);
    if (!rest || (!SAFE_LOWER_STARTERS.has(firstWord(rest)) && !/^[a-z]/.test(rest) && !/^I\b/.test(rest))) return null;
    const formal = tone === 'formal';
    if (word === 'however' || word === 'but') {
      return formal ? { joiner: '; however, ', rest } : { joiner: ', but ', rest: lowerFirst(rest) };
    }
    if (['therefore', 'thus', 'hence', 'consequently', 'so'].includes(word)) {
      return formal ? { joiner: '; therefore, ', rest } : { joiner: ', so ', rest: lowerFirst(rest) };
    }
    if (['also', 'additionally', 'furthermore', 'moreover', 'and'].includes(word)) {
      return { joiner: ', and ', rest: lowerFirst(rest) };
    }
    // meanwhile / instead / otherwise keep their word after a semicolon.
    return { joiner: `; ${word}, `, rest };
  }
  if (!SAFE_LOWER_STARTERS.has(firstWord(body)) && !/^I\b/.test(body)) return null;
  // A repeated pronoun subject can drop out entirely: "She opened the
  // door. She walked in." -> "She opened the door and walked in."
  const prevSubject = prev.match(/^(I|you|he|she|it|we|they)\b/i);
  const nextSubject = body.match(/^(I|you|he|she|it|we|they)\s+(?=[a-z])/i);
  if (prevSubject && nextSubject &&
      prevSubject[1].toLowerCase() === nextSubject[1].toLowerCase()) {
    return { joiner: ' and ', rest: body.slice(nextSubject[0].length) };
  }
  return { joiner: ', and ', rest: lowerFirst(body) };
}

function mergeShortSentences(sentences, tone, strength) {
  const shortMax = strength === 'strong' ? 8 : 6;
  const mergedMax = strength === 'strong' ? 26 : 20;
  const out = [];
  let mergedCount = 0; // original sentences folded into out's last entry
  for (const sentence of sentences) {
    const prev = out[out.length - 1];
    const canMerge = prev && mergedCount < 2 &&
      /\.$/.test(prev) && !/\.\.\.$/.test(prev) &&
      /\.$/.test(sentence) && !/\.\.\.$/.test(sentence) &&
      !/["“”]/.test(prev + sentence) &&
      !/[:;]/.test(sentence) &&
      !NO_MERGE_STARTERS.test(sentence) &&
      (words(prev).length <= shortMax || words(sentence).length <= shortMax) &&
      words(prev).length + words(sentence).length <= mergedMax;
    const joined = canMerge ? mergeJoiner(prev, sentence, tone) : null;
    if (joined) {
      out[out.length - 1] = prev.replace(/\.\s*$/, '') + joined.joiner + joined.rest + '.';
      mergedCount++;
    } else {
      out.push(sentence);
      mergedCount = 1;
    }
  }
  return out;
}

/* Trailing time/place phrases that read just as well up front, which
   is the cheapest honest way to change how a sentence opens. */
const FRONTABLE_ENDINGS = [
  'every day', 'each day', 'every morning', 'every evening', 'every night',
  'in the morning', 'in the evening', 'at night', 'last year', 'next year',
  'last week', 'next week', 'yesterday', 'today', 'tomorrow', 'recently',
  'often', 'usually', 'sometimes', 'now', 'then',
];

const VARYING_OPENERS = {
  natural: ['In fact, ', 'After all, ', 'For that matter, '],
  formal: ['Indeed, ', 'In fact, ', 'Notably, '],
  casual: ['Honestly, ', 'After all, ', 'In fact, '],
};

function varySentenceOpeners(sentences, tone) {
  const openers = VARYING_OPENERS[tone] || VARYING_OPENERS.natural;
  let openerIndex = 0;
  let prevStarter = '';
  return sentences.map(sentence => {
    const starter = firstWord(sentence);
    const repeated = starter && starter === prevStarter;
    prevStarter = starter;
    if (!repeated || words(sentence).length < 4) return sentence;
    if (TRANSITIONS.some(t => sentence.toLowerCase().startsWith(t))) return sentence;
    // Prefer moving a trailing time phrase to the front.
    const body = sentence.replace(/([.!?])\s*$/, '');
    const punct = sentence.match(/([.!?])\s*$/)?.[1] || '.';
    for (const ending of FRONTABLE_ENDINGS) {
      const match = body.match(new RegExp(`^(.*[^,\\s]),?\\s+(${ending})$`, 'i'));
      if (match && words(match[1]).length >= 3) {
        const front = ending[0].toUpperCase() + ending.slice(1);
        const rest = SAFE_LOWER_STARTERS.has(firstWord(match[1]))
          ? lowerFirst(match[1]) : match[1];
        return `${front}, ${rest}${punct}`;
      }
    }
    const opener = openers[openerIndex++ % openers.length];
    const rest = SAFE_LOWER_STARTERS.has(starter) ? lowerFirst(sentence) : sentence;
    return opener + rest;
  });
}

/* Restructure one block of text paragraph by paragraph, so blank-line
   paragraph breaks survive. Light strength never reaches here: it
   promises to leave sentence structure untouched. */
function restructureSentences(text, tone = 'natural', strength = 'medium') {
  return text.split(/\n\s*\n/).map(paragraph => {
    const sentences = splitSentences(paragraph);
    if (sentences.length < 2) return paragraph.trim();
    return varySentenceOpeners(mergeShortSentences(sentences, tone, strength), tone).join(' ');
  }).join('\n\n');
}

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
  out = out.split(/\n\s*\n/).map(paragraph =>
    splitSentences(paragraph).map(sentence => {
      if (words(sentence).length <= splitAbove) return sentence;
      const cut = sentence.search(/;\s|,\s+(and|but|which|while)\s/i);
      if (cut < 40) return sentence;
      const head = sentence.slice(0, cut).trim();
      let tail = sentence.slice(cut).replace(/^[,;]\s*(and\s+|but\s+)?/i, '').trim();
      tail = tail[0].toUpperCase() + tail.slice(1);
      return head + '. ' + tail;
    }).join(' ')
  ).join('\n\n');
  // Then the opposite move for rhythm: fold short choppy sentences
  // together and vary openers that repeat back to back.
  return restructureSentences(out, tone, strength);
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

/* ---------- Sample texts + history ----------
   Samples are original writing made for this tool: one overlaps its
   source on purpose (so a check lights up), one is stiff and robotic
   (so the humanizer has something to fix), and one is clean, natural
   writing that should score low and barely change. History entries
   are plain data; the browser layer persists them to localStorage,
   so nothing here touches storage and the logic stays testable. */
const SAMPLE_TEXTS = [
  {
    id: 'overlapping-essay',
    title: 'Overlapping essay paragraph',
    hint: 'Shares wording with its source — run the check to see it highlighted.',
    text: 'Regular exercise is widely regarded as one of the most effective ways to improve both physical and mental health. Studies show that people who exercise for thirty minutes a day report better sleep, lower stress, and a stronger immune system. In addition, regular exercise is widely regarded as one of the most effective ways to stay independent as you get older.',
    sources: [{
      name: 'Sample source — exercise article',
      text: 'Health experts agree that regular exercise is widely regarded as one of the most effective ways to improve both physical and mental health. Even a daily walk can lift your mood, sharpen your focus, and help you sleep more deeply at night.',
    }],
  },
  {
    id: 'stiff-report',
    title: 'Stiff, robotic report',
    hint: 'Formal and repetitive — try the humanizer, then switch tone and strength.',
    text: 'It is important to note that the utilization of modern technology is essential in order to facilitate communication. Furthermore, it is important to note that individuals utilize digital tools in order to purchase products and obtain information. In conclusion, the utilization of technology will continue to increase due to the fact that it is extremely beneficial.',
    sources: [],
  },
  {
    id: 'clean-writing',
    title: 'Clean, natural writing',
    hint: 'Already human — a check against its source should come back low.',
    text: 'My grandmother kept a tin of buttons by the window, and every winter she would tip them onto the table and sort them by colour while the kettle boiled. I never understood why, but the soft clicking sound still means home to me.',
    sources: [{
      name: 'Sample source — sewing guide',
      text: 'To replace a missing button, thread a needle, knot the end, and sew through each hole several times before tying off underneath the fabric.',
    }],
  },
];

const HISTORY_KEY = 'plagiarism-humanizer-history-v1';
const HISTORY_LIMIT = 20;
const HISTORY_TEXT_LIMIT = 20000;

const clipHistoryText = text => String(text || '').slice(0, HISTORY_TEXT_LIMIT);

/* One history entry. `kind` is 'check' or 'humanize'; checks carry
   the sources and overall score, humanizes carry the result plus the
   tone/strength that produced it, so either can be restored exactly. */
function makeHistoryEntry(kind, data, date = new Date()) {
  const text = clipHistoryText(data.text);
  return {
    id: `${date.getTime()}-${kind}`,
    kind,
    at: date.toISOString(),
    preview: text.replace(/\s+/g, ' ').trim().slice(0, 90),
    text,
    sources: (data.sources || []).map(s => ({
      name: String(s.name || ''),
      text: clipHistoryText(s.text),
    })),
    percent: typeof data.percent === 'number' ? data.percent : null,
    output: data.output ? clipHistoryText(data.output) : '',
    tone: data.tone || '',
    strength: data.strength || '',
  };
}

/* Newest first, capped, and an identical repeat of the newest entry
   (same kind, text and result) replaces it instead of piling up. */
function addHistoryEntry(list, entry) {
  const rest = (Array.isArray(list) ? list : []).filter(e => !(
    e.kind === entry.kind && e.text === entry.text &&
    e.output === entry.output && e.percent === entry.percent &&
    JSON.stringify(e.sources || []) === JSON.stringify(entry.sources || [])
  ));
  return [entry, ...rest].slice(0, HISTORY_LIMIT);
}

/* Tolerant parse of whatever is in storage: bad JSON, a non-array, or
   malformed entries all degrade to the entries that are usable. */
function parseHistory(json) {
  let parsed;
  try { parsed = JSON.parse(json); } catch { return []; }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(e => e && typeof e === 'object' &&
    (e.kind === 'check' || e.kind === 'humanize') &&
    typeof e.text === 'string' && e.text.trim())
    .map(e => ({
      id: String(e.id || ''),
      kind: e.kind,
      at: String(e.at || ''),
      preview: String(e.preview || e.text.replace(/\s+/g, ' ').trim().slice(0, 90)),
      text: clipHistoryText(e.text),
      sources: Array.isArray(e.sources) ? e.sources
        .filter(s => s && typeof s.text === 'string')
        .map(s => ({ name: String(s.name || ''), text: clipHistoryText(s.text) })) : [],
      percent: typeof e.percent === 'number' ? e.percent : null,
      output: typeof e.output === 'string' ? clipHistoryText(e.output) : '',
      tone: String(e.tone || ''),
      strength: String(e.strength || ''),
    }))
    .slice(0, HISTORY_LIMIT);
}


/* Theme choice: a saved 'light'/'dark' always wins; anything else
   (first visit, blocked storage, a stale value) follows the system
   preference. Pure so the rule can be unit-tested outside the DOM. */
const THEME_KEY = 'ph-theme';
function resolveTheme(stored, prefersLight) {
  if (stored === 'light' || stored === 'dark') return stored;
  return prefersLight ? 'light' : 'dark';
}

/* Importing a draft from a local .txt/.md file: only plain-text files
   up to 2 MB are accepted, so a stray binary (a PDF, an image) can
   never dump garbage into the editor. Pure so the rule is testable. */
const IMPORT_MAX_BYTES = 2 * 1024 * 1024;
function validateImportFile(name, type, size) {
  const lower = String(name || '').toLowerCase();
  const textExt = /\.(txt|md|markdown|text)$/.test(lower);
  const textType = !type || type.startsWith('text/') || type === 'application/octet-stream';
  if (!textExt || !textType) return { ok: false, error: 'Only plain-text files (.txt or .md) can be imported.' };
  if (!size) return { ok: false, error: 'That file is empty.' };
  if (size > IMPORT_MAX_BYTES) return { ok: false, error: 'That file is larger than 2 MB — paste the text instead.' };
  return { ok: true, error: '' };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { words, countLabel, splitSentences, textStats, similarity, compareSources, highlightSegments, similarityVerdict, buildOriginalityReport, humanizedFilename, writingPatterns, humanize, restructureSentences, diffWords, SAMPLE_TEXTS, HISTORY_KEY, HISTORY_LIMIT, makeHistoryEntry, addHistoryEntry, parseHistory, TONES, STRENGTHS, THEME_KEY, resolveTheme, IMPORT_MAX_BYTES, validateImportFile };
}

/* ---------- Browser UI ---------- */
if (typeof document !== 'undefined') {
  const $ = id => document.getElementById(id);
  const input = $('inputText'), output = $('outputText');

  /* Theme toggle: flips data-theme on <html> (the inline script in
     index.html set the initial value before first paint), remembers
     the choice, and keeps following the system setting only while
     the user has not made an explicit choice. Storage failures are
     ignored — the toggle still works for the session. */
  const themeToggle = $('themeToggle');
  const systemLight = window.matchMedia('(prefers-color-scheme: light)');
  const storedTheme = () => {
    try { return localStorage.getItem(THEME_KEY); } catch { return null; }
  };
  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    themeToggle.setAttribute('aria-pressed', String(theme === 'light'));
    themeToggle.textContent = theme === 'light'
      ? 'Switch to dark theme' : 'Switch to light theme';
  }
  applyTheme(resolveTheme(storedTheme(), systemLight.matches));
  themeToggle.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    applyTheme(next);
    try { localStorage.setItem(THEME_KEY, next); } catch { /* session-only */ }
  });
  systemLight.addEventListener?.('change', event => {
    if (!storedTheme()) applyTheme(resolveTheme(null, event.matches));
  });


  /* Source list: one entry to start, more added on demand. Each has
     an editable name (shown beside its score) and a remove button;
     the last remaining entry cannot be removed. Editing any source
     makes a shown result stale, so it clears like editing your text. */
  /* Snapshot of the last completed check, for the exportable report.
     Editing your text or any source clears it along with the shown
     result, so a downloaded report can never describe stale input. */
  let lastCheck = null;
  const reportButtons = () =>
    [$('downloadReportMdBtn'), $('downloadReportTxtBtn'), $('copySummaryBtn')];
  const clearResult = () => {
    $('similarity').innerHTML = '';
    lastCheck = null;
    for (const btn of reportButtons()) btn.disabled = true;
    $('reportStatus').textContent = 'Run a check first — the report exports that result.';
  };
  let sourceCount = 0;
  function addSource(initial) {
    sourceCount++;
    const entry = document.createElement('div');
    entry.className = 'source-entry';
    const head = document.createElement('div');
    head.className = 'source-head';
    const name = document.createElement('input');
    name.type = 'text';
    name.className = 'source-name';
    name.value = initial?.name || `Source ${sourceCount}`;
    name.setAttribute('aria-label', 'Source name');
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'remove-source';
    remove.textContent = 'Remove';
    remove.addEventListener('click', () => {
      if ($('sourceList').children.length <= 1) return;
      entry.remove();
      clearResult();
    });
    head.append(name, remove);
    const text = document.createElement('textarea');
    text.className = 'source-text';
    text.rows = 6;
    text.value = initial?.text || '';
    text.placeholder = 'Paste the original source text here to check for overlapping phrases…';
    text.setAttribute('aria-label', 'Source text');
    name.addEventListener('input', clearResult);
    text.addEventListener('input', clearResult);
    entry.append(head, text);
    $('sourceList').appendChild(entry);
    return text;
  }
  const readSources = () => [...$('sourceList').children].map(entry => ({
    name: entry.querySelector('.source-name').value,
    text: entry.querySelector('.source-text').value,
  }));
  $('addSourceBtn').addEventListener('click', () => { addSource().focus(); clearResult(); });
  addSource();

  /* Replace the whole source list (sample load / history restore).
     Always leaves at least one entry, matching the remove rule. */
  function setSources(sources) {
    $('sourceList').textContent = '';
    sourceCount = 0;
    if (!sources?.length) { addSource(); return; }
    for (const source of sources) addSource(source);
  }

  /* History lives only in this browser's localStorage. Storage can
     be unavailable (private mode, file:// quirks), so every access
     is guarded and the tool keeps working without it. */
  const loadHistory = () => {
    try { return parseHistory(localStorage.getItem(HISTORY_KEY)); }
    catch { return []; }
  };
  let history = loadHistory();
  const saveHistory = () => {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(history)); }
    catch { /* storage full or blocked: history just won't persist */ }
  };

  function renderHistory() {
    const box = $('historyList');
    box.textContent = '';
    $('clearHistoryBtn').disabled = !history.length;
    if (!history.length) {
      const empty = document.createElement('p');
      empty.className = 'muted';
      empty.textContent = 'No history yet — run a check or humanize some text and it will be saved here, in this browser only.';
      box.appendChild(empty);
      return;
    }
    for (const entry of history) {
      const row = document.createElement('div');
      row.className = 'history-entry';
      const meta = document.createElement('div');
      meta.className = 'history-meta';
      const when = entry.at ? new Date(entry.at) : null;
      const whenText = when && !Number.isNaN(when.getTime())
        ? when.toLocaleString() : 'earlier';
      const detail = entry.kind === 'check'
        ? `Originality check · ${entry.percent ?? '—'}% overall · ${whenText}`
        : `Humanized (${entry.tone || 'natural'}, ${entry.strength || 'medium'}) · ${whenText}`;
      const title = document.createElement('strong');
      title.textContent = detail;
      const preview = document.createElement('span');
      preview.className = 'muted';
      preview.textContent = entry.preview;
      meta.append(title, preview);
      const restore = document.createElement('button');
      restore.type = 'button';
      restore.textContent = 'Restore';
      restore.addEventListener('click', () => restoreEntry(entry));
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Delete';
      remove.addEventListener('click', () => {
        history = history.filter(e => e !== entry);
        saveHistory();
        renderHistory();
      });
      row.append(meta, restore, remove);
      box.appendChild(row);
    }
  }

  function recordHistory(kind, data) {
    if (!data.text?.trim()) return;
    history = addHistoryEntry(history, makeHistoryEntry(kind, data));
    saveHistory();
    renderHistory();
  }

  function restoreEntry(entry) {
    input.value = entry.text;
    setSources(entry.sources);
    for (const [name, value] of [['tone', entry.tone], ['strength', entry.strength]]) {
      if (!value) continue;
      const radio = document.querySelector(`input[name="${name}"][value="${value}"]`);
      if (radio) radio.checked = true;
    }
    if (entry.kind === 'humanize' && entry.output) {
      output.value = entry.output;
      $('outputLabel').textContent =
        `Humanized result (${entry.tone || 'natural'}, ${entry.strength || 'medium'})`;
      $('outputWrap').hidden = false;
      renderDiff(entry.text, entry.output);
    } else {
      $('outputWrap').hidden = true;
    }
    renderStats();
    clearResult();
    $('historyStatus').textContent = entry.kind === 'check'
      ? 'Restored — run the check again to see its scores.'
      : 'Restored your text and its humanized result.';
    input.focus();
  }

  $('clearHistoryBtn').addEventListener('click', () => {
    history = [];
    saveHistory();
    renderHistory();
    $('historyStatus').textContent = 'History cleared.';
  });

  /* Sample texts: one click loads the text (and its source, when it
     has one) so the check and humanizer can be tried instantly. */
  function loadSample(sample) {
    input.value = sample.text;
    setSources(sample.sources);
    $('outputWrap').hidden = true;
    renderStats();
    clearResult();
    $('sampleStatus').textContent = sample.hint;
    input.focus();
  }
  for (const sample of SAMPLE_TEXTS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = sample.title;
    btn.addEventListener('click', () => loadSample(sample));
    $('sampleButtons').appendChild(btn);
  }
  renderHistory();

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
    $('wordCount').textContent = countLabel(input.value);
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
      empty.textContent = 'Start writing above and this report will flag repeated sentence starters, transition-word density, passive-voice hints and overused words.';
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
    section('Overused words', report.overusedWords.length
      ? report.overusedWords.map(w => `\u201c${w.word}\u201d \u00d7${w.count} (${w.share}% of all words)`)
      : ['No content word repeats three or more times.']);
    if (report.hints.length) section('Worth fixing', report.hints);
  }

  $('checkBtn').addEventListener('click', () => {
    const sources = readSources();
    const result = compareSources(input.value, sources);
    const verdict = similarityVerdict(result.percent);
    // Only a check that actually scored sources can be exported;
    // a "paste a source / more text" note leaves the buttons off.
    lastCheck = result.sources.length
      ? { text: input.value, result, date: new Date() }
      : null;
    for (const btn of reportButtons()) btn.disabled = !lastCheck;
    $('reportStatus').textContent = lastCheck
      ? 'Report ready — download it or copy the summary.'
      : 'Run a check first — the report exports that result.';
    if (lastCheck) {
      recordHistory('check', { text: input.value, sources, percent: result.percent });
    }
    const box = $('similarity');
    box.textContent = '';
    const meter = document.createElement('div');
    meter.className = 'meter';
    const fill = document.createElement('div');
    fill.className = 'fill';
    fill.style.width = result.percent + '%';
    meter.appendChild(fill);
    const summary = document.createElement('p');
    const strong = document.createElement('strong');
    strong.textContent = `${result.percent}% overall similarity`;
    summary.append(strong, document.createTextNode(
      ` across ${result.sources.length} source${result.sources.length === 1 ? '' : 's'}. ${result.note || verdict}`));
    box.append(meter, summary);
    // One score card per source: its own meter, percentage and the
    // phrases it shares with your text. Names and phrases go in via
    // textContent, so pasted markup can never become live HTML.
    for (const s of result.sources) {
      const card = document.createElement('div');
      card.className = 'source-score';
      const heading = document.createElement('h3');
      heading.textContent = `${s.name} — ${s.percent}% similarity (${s.sourceWords} words)`;
      const sMeter = document.createElement('div');
      sMeter.className = 'meter';
      const sFill = document.createElement('div');
      sFill.className = 'fill';
      sFill.style.width = s.percent + '%';
      sMeter.appendChild(sFill);
      card.append(heading, sMeter);
      if (s.note) {
        const note = document.createElement('p');
        note.className = 'muted';
        note.textContent = s.note;
        card.appendChild(note);
      } else if (s.matchedPhrases.length) {
        const ul = document.createElement('ul');
        for (const phrase of s.matchedPhrases) {
          const li = document.createElement('li');
          li.textContent = `“${phrase}…”`;
          ul.appendChild(li);
        }
        card.appendChild(ul);
      } else {
        const none = document.createElement('p');
        none.className = 'muted';
        none.textContent = 'No matching phrases with this source.';
        card.appendChild(none);
      }
      box.appendChild(card);
    }
    if (result.matchedRanges.length) {
      const label = document.createElement('p');
      label.className = 'highlight-label';
      label.textContent = 'Your text with the matched passages highlighted:';
      const preview = document.createElement('div');
      preview.className = 'highlight-preview';
      for (const segment of highlightSegments(input.value, sources)) {
        if (segment.matched) {
          const mark = document.createElement('mark');
          mark.textContent = segment.text;
          preview.appendChild(mark);
        } else {
          preview.appendChild(document.createTextNode(segment.text));
        }
      }
      box.append(label, preview);
    }
  });

  /* Export the snapshot from the last check. The report is built at
     click time from that snapshot, so its date is the check's date
     and its scores are exactly the ones on screen. */
  function downloadReport(format) {
    if (!lastCheck) return;
    const report = buildOriginalityReport(lastCheck.text, lastCheck.result, lastCheck.date);
    const isMarkdown = format === 'md';
    const blob = new Blob([isMarkdown ? report.markdown : report.text],
      { type: isMarkdown ? 'text/markdown' : 'text/plain' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${report.filenameBase}.${format}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    $('reportStatus').textContent = `Downloaded ${link.download}.`;
  }
  $('downloadReportMdBtn').addEventListener('click', () => downloadReport('md'));
  $('downloadReportTxtBtn').addEventListener('click', () => downloadReport('txt'));

  /* Clipboard with a fallback for contexts where the async Clipboard
     API is unavailable (e.g. a plain file:// page): a temporary
     textarea plus execCommand, reporting honestly if both fail. */
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const helper = document.createElement('textarea');
      helper.value = text;
      helper.style.position = 'fixed';
      helper.style.opacity = '0';
      document.body.appendChild(helper);
      helper.select();
      let copied = false;
      try { copied = document.execCommand('copy'); } catch { copied = false; }
      helper.remove();
      return copied;
    }
  }

  $('copySummaryBtn').addEventListener('click', async () => {
    if (!lastCheck) return;
    const { summary } = buildOriginalityReport(lastCheck.text, lastCheck.result, lastCheck.date);
    $('reportStatus').textContent = await copyText(summary)
      ? 'Summary copied ✓'
      : 'Copy failed in this browser — download the report instead.';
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

  /* Only an explicit Humanize click is recorded; the tone/strength
     re-runs below pass record=false so comparing registers does not
     fill the history with near-duplicates. */
  function renderOutputCount() {
    const count = words(output.value).length;
    $('outputWordCount').textContent = countLabel(output.value);
    $('downloadOutputBtn').disabled = count === 0;
  }

  function runHumanize(record = true) {
    const tone = selectedTone(), strength = selectedStrength();
    output.value = humanize(input.value, tone, strength);
    $('outputLabel').textContent = `Humanized result (${tone}, ${strength})`;
    $('outputStatus').textContent = '';
    renderOutputCount();
    $('outputWrap').hidden = false;
    renderDiff(input.value, output.value);
    if (record) {
      recordHistory('humanize', {
        text: input.value, sources: readSources(),
        output: output.value, tone, strength,
      });
    }
  }

  $('humanizeBtn').addEventListener('click', () => runHumanize());

  // Switching tone or strength after a result is on screen re-runs it,
  // so the registers and strengths can be compared without re-clicking.
  for (const radio of document.querySelectorAll('input[name="tone"], input[name="strength"]')) {
    radio.addEventListener('change', () => {
      if (!$('outputWrap').hidden) runHumanize(false);
    });
  }

  $('copyBtn').addEventListener('click', async () => {
    $('copyBtn').textContent = await copyText(output.value) ? 'Copied ✓' : 'Copy failed';
    setTimeout(() => { $('copyBtn').textContent = 'Copy result'; }, 1500);
  });

  /* Download the result exactly as shown (including any manual
     edits in the output box) as a plain-text file, generated
     locally like the originality report. */
  $('downloadOutputBtn').addEventListener('click', () => {
    if (!words(output.value).length) return;
    const filename = humanizedFilename(selectedTone(), selectedStrength());
    const blob = new Blob([output.value], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    $('outputStatus').textContent = `Downloaded ${filename}.`;
  });

  // Manual edits to the result keep its word count (and the
  // download button's enabled state) honest.
  output.addEventListener('input', () => {
    renderOutputCount();
    $('outputStatus').textContent = '';
  });

  $('useOutputBtn').addEventListener('click', () => {
    input.value = output.value;
    renderStats();
    clearResult();
  });

  // A highlight preview describes the exact text that was checked;
  // editing your text (or any source, handled in addSource) makes it
  // stale, so clear the old result.

  /* Import a draft from a local file (button or drag-and-drop onto
     the editor). The file is read in the browser only — nothing is
     uploaded — and a fresh import clears any stale result, like
     editing the text by hand does. */
  async function importFile(file) {
    const status = $('importStatus');
    if (!file) return;
    const check = validateImportFile(file.name, file.type, file.size);
    if (!check.ok) { status.textContent = check.error; return; }
    try {
      const text = (await file.text()).replace(/^\uFEFF/, '');
      if (!text.trim()) { status.textContent = 'That file has no text in it.'; return; }
      input.value = text;
      $('outputWrap').hidden = true;
      renderStats();
      clearResult();
      status.textContent = `Imported ${file.name} (${countLabel(text).split(' \u00b7 ')[0]}) \u2014 read locally, nothing uploaded.`;
      input.focus();
    } catch {
      status.textContent = 'That file could not be read \u2014 try pasting the text instead.';
    }
  }
  $('importBtn').addEventListener('click', () => $('importFile').click());
  $('importFile').addEventListener('change', event => {
    importFile(event.target.files[0]);
    event.target.value = '';
  });
  input.addEventListener('dragover', event => event.preventDefault());
  input.addEventListener('drop', event => {
    const file = event.dataTransfer?.files?.[0];
    if (file) { event.preventDefault(); importFile(file); }
  });

  input.addEventListener('input', () => { renderStats(); clearResult(); });
  renderStats();
}
