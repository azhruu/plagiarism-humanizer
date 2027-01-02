'use client';

import { useRef, useState } from 'react';

const card = 'rounded-2xl border border-[#2a2a2a] bg-[#1a1a1a] p-6';
const textarea =
  'w-full rounded-xl border border-[#2a2a2a] bg-[#0f0f0f] p-4 text-[15px] leading-relaxed text-neutral-100 placeholder:text-neutral-500 outline-none focus:border-neutral-500 resize-y';
const whiteBtn =
  'rounded-full bg-white px-6 py-2.5 text-sm font-semibold text-black transition hover:bg-neutral-200 disabled:cursor-not-allowed disabled:opacity-50';
const ghostBtn =
  'rounded-full border border-[#2a2a2a] bg-transparent px-5 py-2.5 text-sm font-medium text-neutral-200 transition hover:border-neutral-500 disabled:cursor-not-allowed disabled:opacity-50';

export default function Home() {
  const [tab, setTab] = useState('plagiarism');
  return (
    <main className="mx-auto min-h-screen w-full max-w-5xl px-5 py-14">
      <h1 className="text-center text-3xl font-semibold tracking-tight text-neutral-50">
        Plagiarism Checker <span className="text-neutral-500">&amp; Humanizer</span>
      </h1>

      <div className="mx-auto mt-10 flex w-fit rounded-full border border-[#2a2a2a] bg-[#1a1a1a] p-1">
        {[
          ['plagiarism', 'Plagiarism'],
          ['humanizer', 'Humanizer'],
        ].map(([value, label]) => (
          <button
            key={value}
            onClick={() => setTab(value)}
            className={
              'rounded-full px-6 py-2 text-sm font-medium transition ' +
              (tab === value ? 'bg-white text-black' : 'text-neutral-400 hover:text-neutral-100')
            }
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-8">{tab === 'plagiarism' ? <Plagiarism /> : <Humanizer />}</div>
    </main>
  );
}

/* Upload a .txt / .docx / .pdf file and put its text into a textarea. */
function useUpload(setText, setError) {
  const inputRef = useRef(null);
  const [uploading, setUploading] = useState(false);

  async function onFile(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    if (file.name.toLowerCase().endsWith('.txt')) {
      setText(await file.text());
      return;
    }
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/extract', { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not read that file.');
      setText(data.text);
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  }

  const button = (
    <>
      <button type="button" className={ghostBtn} disabled={uploading} onClick={() => inputRef.current.click()}>
        {uploading ? 'Reading file…' : 'Upload .txt / .docx / .pdf'}
      </button>
      <input ref={inputRef} type="file" accept=".txt,.docx,.pdf" hidden onChange={onFile} />
    </>
  );
  return button;
}

function Plagiarism() {
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const uploadButton = useUpload(setText, setError);

  async function check() {
    setError('');
    setResult(null);
    if (!text.trim()) return setError('Paste or upload some text first.');
    setLoading(true);
    try {
      const res = await fetch('/api/plagiarism', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Check failed. Please try again.');
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className={card}>
      <textarea
        className={textarea}
        rows={10}
        placeholder="Paste your text here…"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="mt-5 flex flex-wrap items-center gap-3">
        {uploadButton}
        <button type="button" className={whiteBtn} disabled={loading} onClick={check}>
          {loading ? 'Checking…' : 'Check'}
        </button>
        {loading && <span className="text-sm text-neutral-500">Searching the web sentence by sentence…</span>}
      </div>
      {error && <p className="mt-4 text-sm text-red-400">{error}</p>}

      {result && (
        <div className="mt-8 border-t border-[#2a2a2a] pt-8">
          <div className="text-center">
            <div
              className={
                'text-6xl font-bold tracking-tight ' +
                (result.percent < 15 ? 'text-green-400' : result.percent < 40 ? 'text-yellow-400' : 'text-red-400')
              }
            >
              {result.percent}%
            </div>
            <div className="mt-1 text-sm uppercase tracking-widest text-neutral-500">Plagiarism</div>
            {result.note && <p className="mt-3 text-sm text-neutral-500">{result.note}</p>}
          </div>

          <h2 className="mt-8 text-sm font-semibold uppercase tracking-widest text-neutral-400">Your text</h2>
          <p className="mt-3 whitespace-pre-wrap rounded-xl border border-[#2a2a2a] bg-[#0f0f0f] p-4 text-[15px] leading-relaxed text-neutral-300">
            {result.sentences.map((s, i) =>
              s.matched ? (
                <mark key={i} className="rounded bg-red-500/25 px-0.5 text-neutral-100">
                  {s.text}{' '}
                </mark>
              ) : (
                <span key={i}>{s.text} </span>
              )
            )}
          </p>

          {result.sources.length > 0 && (
            <>
              <h2 className="mt-8 text-sm font-semibold uppercase tracking-widest text-neutral-400">Sources</h2>
              <ul className="mt-3 space-y-2">
                {result.sources.map((source) => (
                  <li key={source.url} className="truncate text-sm">
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-neutral-300 underline decoration-neutral-600 underline-offset-4 hover:text-white"
                    >
                      {source.title || source.url}
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}

function Humanizer() {
  const [text, setText] = useState('');
  const [output, setOutput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const uploadButton = useUpload(setText, setError);

  async function humanize() {
    setError('');
    setCopied(false);
    if (!text.trim()) return setError('Paste or upload some text first.');
    setLoading(true);
    try {
      const res = await fetch('/api/humanize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Humanizing failed. Please try again.');
      setOutput(data.text);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function copy() {
    await navigator.clipboard.writeText(output);
    setCopied(true);
  }

  return (
    <section className={card}>
      <div className="grid gap-5 md:grid-cols-2">
        <div>
          <label className="mb-2 block text-sm font-medium text-neutral-400">Input</label>
          <textarea
            className={textarea}
            rows={12}
            placeholder="Paste your text here…"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        <div>
          <label className="mb-2 block text-sm font-medium text-neutral-400">Humanized</label>
          <textarea
            className={textarea}
            rows={12}
            placeholder="Your humanized text will appear here…"
            value={output}
            onChange={(e) => setOutput(e.target.value)}
          />
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        {uploadButton}
        <button type="button" className={whiteBtn} disabled={loading} onClick={humanize}>
          {loading ? 'Humanizing…' : 'Humanize'}
        </button>
        <button type="button" className={ghostBtn} disabled={!output} onClick={copy}>
          {copied ? 'Copied!' : 'Copy'}
        </button>
      </div>
      {error && <p className="mt-4 text-sm text-red-400">{error}</p>}
    </section>
  );
}
