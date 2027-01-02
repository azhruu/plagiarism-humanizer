import { NextResponse } from 'next/server';
import mammoth from 'mammoth';
import pdfParse from 'pdf-parse/lib/pdf-parse.js';

/* Extract plain text from an uploaded .docx or .pdf file.
   (.txt files are read directly in the browser.) */

export async function POST(request) {
  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  if (!file || typeof file === 'string') {
    return NextResponse.json({ error: 'No file received.' }, { status: 400 });
  }

  const name = file.name.toLowerCase();
  const buffer = Buffer.from(await file.arrayBuffer());

  try {
    let text = '';
    if (name.endsWith('.docx')) {
      text = (await mammoth.extractRawText({ buffer })).value;
    } else if (name.endsWith('.pdf')) {
      text = (await pdfParse(buffer)).text;
    } else if (name.endsWith('.txt')) {
      text = buffer.toString('utf8');
    } else {
      return NextResponse.json(
        { error: 'Only .txt, .docx and .pdf files are supported.' },
        { status: 400 }
      );
    }

    text = text.trim();
    if (!text) {
      return NextResponse.json({ error: 'No text found in that file.' }, { status: 400 });
    }
    return NextResponse.json({ text });
  } catch {
    return NextResponse.json(
      { error: 'Could not read that file. It may be corrupted or password-protected.' },
      { status: 400 }
    );
  }
}
