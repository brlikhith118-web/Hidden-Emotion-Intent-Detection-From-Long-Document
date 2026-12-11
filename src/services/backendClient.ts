import { AnalysisResult } from '../types';
import { getCurrentSession } from './authService';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000/api';

function authorizationHeader(): HeadersInit {
  const token = getCurrentSession()?.token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function toAnalysisResult(payload: any): AnalysisResult {
  return {
    ...payload,
    fileName: payload.fileName,
    processingTimeMs: payload.processingTimeMs || 0,
    overallToneDesc: payload.overallToneDesc || `The analysis detected ${payload.detectedEmotion}.`,
    contextualFlowAnalysis: payload.contextualFlowAnalysis || payload.detectedIntent,
    keySupportingSentences: payload.keySupportingSentences || [],
    empatheticResponse: payload.empatheticResponse || {
      empathetic: 'The document has been analyzed for emotion and intent.',
      diplomatic: 'Analysis completed successfully.',
      executive: 'Review the generated report for supporting evidence.',
      recommendedNextStep: 'Review the source document and analysis output.'
    }
  };
}

async function request(path: string, init: RequestInit): Promise<any> {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { ...authorizationHeader(), ...init.headers }
  });
  if (!response.ok) {
    const message = (await response.json().catch(() => null))?.detail || 'Backend request failed';
    throw new Error(message);
  }
  return response.json();
}

export async function analyzeTextWithBackend(text: string, title?: string): Promise<AnalysisResult> {
  return toAnalysisResult(await request('/analyses/text', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, title })
  }));
}

export async function analyzeFileWithBackend(file: File, title?: string): Promise<AnalysisResult> {
  const form = new FormData();
  form.append('file', file);
  if (title) form.append('title', title);
  return toAnalysisResult(await request('/analyses/upload', { method: 'POST', body: form }));
}

export async function getBackendHistory(): Promise<AnalysisResult[]> {
  return (await request('/analyses', { method: 'GET' })).map(toAnalysisResult);
}
