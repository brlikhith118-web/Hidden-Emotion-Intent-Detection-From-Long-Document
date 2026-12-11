export type DocumentDomain = 
  | 'Community Development'
  | 'Education'
  | 'Medical & Health' 
  | 'Customer Support' 
  | 'HR & Workplace' 
  | 'Legal & Contract'
  | 'Banking & Finance'
  | 'Housing & Real Estate'
  | 'Travel & Transportation'
  | 'Personal Experiences'
  | 'General Communication';

export interface SentimentSplit {
  positive: number; // e.g. 72%
  neutral: number;  // e.g. 18%
  negative: number; // e.g. 10%
}

export interface TrajectoryPhase {
  phase: 'Beginning' | 'Middle' | 'Peak' | 'Ending';
  label: string;
  sentimentScore: number; // -1.0 to 1.0
  dominantEmotion: string;
  intensity: number; // 0 - 100
  excerpt: string;
  supportingSentence?: string;
  isExplicit?: boolean;
}

export interface SemanticChunk {
  chunk_id: string;
  position: number;
  text: string;
  main_event: string;
  entities: string[];
  problem_or_need: string;
  action_taken: string;
  reason_for_action: string;
  desired_outcome: string;
  result: string;
  emotional_evidence: string[];
  local_intent: string;
}

export interface CanonicalAnalysisResult {
  // Document Identity & Isolation
  document_id: string;
  analysis_id: string;
  document_hash: string;
  detected_domain: DocumentDomain;

  // Semantic & Event Representation
  semantic_chunks: SemanticChunk[];
  event_timeline: {
    stage: string;
    description: string;
    impact: string;
  }[];
  entities: {
    persons: string[];
    organizations: string[];
    locations: string[];
    concepts: string[];
  };
  problems_or_needs: string[];
  actions: string[];
  desired_outcomes: string[];
  local_intents: string[];
  global_intent: string;

  // Emotional Representation
  explicit_emotions: string[];
  inferred_emotions: string[];
  emotion_trajectory: TrajectoryPhase[];
  dominant_emotion: string;
  secondary_emotions: string[];
  overall_tone: string;
  hidden_emotion: string;
  hidden_emotion_reasoning: string;

  // Evidence & Grounding
  shortSummary: string;
  supporting_evidence: string[];
  resolution: string;
  intent_confidence: number;
  emotion_confidence: number;
  grounding_score: number;
  validation_status: 'passed' | 'repaired' | 'failed';
  validation_notes: string[];
}

export interface AnalysisResult extends Partial<CanonicalAnalysisResult> {
  id: string; // alias to document_id for UI
  title: string;
  fileName?: string;
  domain: DocumentDomain; // alias to detected_domain
  wordCount: number;
  analyzedAt: string;
  processingTimeMs: number;
  originalText: string;

  // Simple short summary telling the whole document information
  shortSummary: string;

  // Visual UI mappings
  detectedEmotion: string; // maps to dominant_emotion
  emotionConfidence: number;
  hiddenEmotion: string;
  overallTone: string;
  overallToneDesc: string;
  sentimentSplit: SentimentSplit;

  detectedIntent: string; // maps to global_intent
  intentConfidence: number;
  contextualFlowAnalysis: string;
  keySupportingSentences: string[]; // 3-4 extracted sentences with target icons

  empatheticResponse: {
    empathetic: string;
    diplomatic: string;
    executive: string;
    recommendedNextStep: string;
  };

  trajectory: TrajectoryPhase[]; // maps to emotion_trajectory
}

export interface MetricTrendPoint {
  date: string;
  documentsAnalyzed: number;
  hiddenEmotionsDetected: number;
  timeSavedMinutes: number;
}

