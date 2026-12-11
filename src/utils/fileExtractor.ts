import * as mammoth from 'mammoth';
import * as pdfjs from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// Set worker source to locally bundled worker
if (typeof window !== 'undefined' && pdfjs.GlobalWorkerOptions) {
  pdfjs.GlobalWorkerOptions.workerSrc = pdfjsWorker;
}

/**
 * Extracts plain text from user-uploaded PDF, DOCX, DOC, or TXT files.
 */
export async function extractTextFromFile(file: File): Promise<{ text: string; fileName: string }> {
  const fileName = file.name;
  const extension = fileName.split('.').pop()?.toLowerCase() || '';

  if (extension === 'docx' || extension === 'doc') {
    try {
      const arrayBuffer = await file.arrayBuffer();
      const result = await mammoth.extractRawText({ arrayBuffer });
      if (result.value && result.value.trim().length > 0) {
        return { text: result.value.trim(), fileName };
      }
    } catch (err) {
      console.warn('DOCX extraction with mammoth failed, attempting text read fallback', err);
    }
  }

  if (extension === 'pdf') {
    try {
      const arrayBuffer = await file.arrayBuffer();
      const loadingTask = pdfjs.getDocument({ 
        data: new Uint8Array(arrayBuffer),
        useSystemFonts: true,
        disableFontFace: true
      });
      const pdf = await loadingTask.promise;
      
      let fullText = '';
      for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
        const page = await pdf.getPage(pageNum);
        const textContent = await page.getTextContent();
        const pageStrings = textContent.items
          .map((item: any) => item.str || '')
          .filter(Boolean);
        fullText += pageStrings.join(' ') + '\n\n';
      }

      if (fullText.trim().length > 0) {
        return { text: fullText.trim(), fileName };
      }
    } catch (pdfErr) {
      console.warn('PDF parsing with pdfjs-dist encountered error, checking raw binary string', pdfErr);
      // Fallback binary text stream extraction for simple PDFs
      const text = await extractRawPdfStrings(file);
      if (text.length > 30) {
        return { text, fileName };
      }
      throw new Error('No readable text found in PDF. Please verify the document contains selectable text.');
    }
  }

  // Default: Plain text reader for .txt, .md, .log, etc.
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = (e.target?.result as string) || '';
      resolve({ text: text.trim(), fileName });
    };
    reader.onerror = () => reject(new Error('Failed to read file contents'));
    reader.readAsText(file);
  });
}

/**
 * Fallback lightweight text extractor for unencrypted PDFs
 */
async function extractRawPdfStrings(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  // Inspect printable ASCII blocks
  for (let i = 0; i < bytes.length; i++) {
    const code = bytes[i];
    if ((code >= 32 && code <= 126) || code === 10 || code === 13) {
      binary += String.fromCharCode(code);
    } else {
      binary += ' ';
    }
  }

  // Extract text within BT (begin text) and ET (end text) blocks or parenthesized strings (text)
  const matches = binary.match(/\(([^()]{3,})\)/g);
  if (matches && matches.length > 0) {
    return matches.map(m => m.slice(1, -1)).join(' ');
  }
  return '';
}
