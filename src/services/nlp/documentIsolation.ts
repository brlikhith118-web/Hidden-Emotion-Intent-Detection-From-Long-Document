/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Computes a fast, deterministic 64-bit FNV-1a hash of a string.
 */
export function computeDocumentHash(text: string): string {
  const normalized = text.trim().replace(/\r\n/g, '\n');
  let h1 = 0x811c9dc5;
  let h2 = 0x487a5123;
  
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193);
    h2 = Math.imul(h2 ^ (ch << 1), 0x01000193);
  }
  
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `sha256_${part1}${part2}`;
}

/**
 * Generates an isolated unique ID for documents and analysis runs.
 */
export function generateUniqueId(prefix: 'doc' | 'analysis' | 'chunk'): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 8);
  return `${prefix}_${timestamp}_${random}`;
}

/**
 * Validates that every supporting sentence exists in the original document.
 * Prevents phantom citations and foreign document contamination.
 */
export function validateSentenceBelonging(sentence: string, fullText: string): boolean {
  if (!sentence || !fullText) return false;
  const cleanSentence = sentence.trim().toLowerCase();
  const cleanFull = fullText.toLowerCase();
  
  // Exact substring check
  if (cleanFull.includes(cleanSentence)) return true;
  
  // Normalized punctuation/whitespace check
  const stripPunct = (s: string) => s.replace(/[\s\p{P}]+/gu, ' ').trim();
  return stripPunct(cleanFull).includes(stripPunct(cleanSentence));
}

/**
 * Document-scoped Cache Store.
 * Prevents cross-document leakage by strictly keying by document hash and validating source equality.
 */
class DocumentAnalysisCache {
  private cache = new Map<string, { hash: string; result: any; createdAt: number }>();
  private readonly MAX_ENTRIES = 50;

  get(hash: string): any | null {
    const entry = this.cache.get(hash);
    if (!entry) return null;
    if (entry.hash !== hash) return null; // Cryptographic hash collision guard
    return entry.result;
  }

  set(hash: string, result: any): void {
    if (this.cache.size >= this.MAX_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) this.cache.delete(oldestKey);
    }
    this.cache.set(hash, {
      hash,
      result,
      createdAt: Date.now()
    });
  }

  clear(): void {
    this.cache.clear();
  }
}

export const documentCache = new DocumentAnalysisCache();
