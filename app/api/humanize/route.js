import { NextResponse } from 'next/server';

/* Humanizer: rewrite with Gemini (free tier) in a natural, simple
   human tone, without changing the meaning. */

export async function POST(request) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: 'GEMINI_API_KEY is not set. Add it to .env.local (see .env.example).' },
      { status: 500 }
    );
  }

  const { text } = await request.json().catch(() => ({}));
  if (!text?.trim()) {
    return NextResponse.json({ error: 'Please paste some text first.' }, { status: 400 });
  }

  // Try models in order: if one is overloaded (503) or rate-limited
  // (429) on the free tier, fall back to the next.
  const models = process.env.GEMINI_MODEL
    ? [process.env.GEMINI_MODEL]
    : ['gemini-flash-latest', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'];
  let res;
  try {
    for (const model of models) {
      try {
        res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          signal: AbortSignal.timeout(20000),
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            systemInstruction: {
              parts: [
                {
                  text:
                    'Rewrite the user\'s text in a natural, simple human tone. ' +
                    'Keep the exact same meaning, facts and paragraph structure. ' +
                    'Use plain everyday words, natural contractions and varied sentence lengths. ' +
                    'Reply with only the rewritten text, nothing else.',
                },
              ],
            },
            contents: [{ parts: [{ text }] }],
          }),
        }
      );
        if (res.ok || (res.status !== 503 && res.status !== 429 && res.status !== 404)) break;
      } catch {
        res = null; // timed out or network error: try the next model
      }
    }
    if (!res) {
      throw new Error('Gemini is busy right now (free tier). Please wait a minute and try again.');
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(
        res.status === 503 || res.status === 429
          ? 'Gemini is busy right now (free tier). Please wait a minute and try again.'
          : `Gemini API error (${res.status}). ${detail.slice(0, 300)}`
      );
    }
    const data = await res.json();
    const rewritten = data.candidates?.[0]?.content?.parts
      ?.map((part) => part.text || '')
      .join('')
      .trim();
    if (!rewritten) throw new Error('The model returned an empty result. Please try again.');

    return NextResponse.json({ text: rewritten });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Humanizing failed.' }, { status: 502 });
  }
}
