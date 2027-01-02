import { NextResponse } from 'next/server';

/* Humanizer: rewrite with an LLM in a natural, simple human tone,
   without changing the meaning. */

export async function POST(request) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: 'OPENAI_API_KEY is not set. Add it to .env.local (see .env.example).' },
      { status: 500 }
    );
  }

  const { text } = await request.json().catch(() => ({}));
  if (!text?.trim()) {
    return NextResponse.json({ error: 'Please paste some text first.' }, { status: 400 });
  }

  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content:
              'Rewrite the user\'s text in a natural, simple human tone. ' +
              'Keep the exact same meaning, facts and paragraph structure. ' +
              'Use plain everyday words, natural contractions and varied sentence lengths. ' +
              'Reply with only the rewritten text, nothing else.',
          },
          { role: 'user', content: text },
        ],
      }),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`LLM API error (${res.status}). Check your OPENAI_API_KEY. ${detail.slice(0, 200)}`);
    }

    const data = await res.json();
    const rewritten = data.choices?.[0]?.message?.content?.trim();
    if (!rewritten) throw new Error('The model returned an empty result. Please try again.');

    return NextResponse.json({ text: rewritten });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Humanizing failed.' }, { status: 502 });
  }
}
