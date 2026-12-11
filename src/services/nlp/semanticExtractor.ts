/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { SemanticChunk } from '../../types';
import { generateUniqueId } from './documentIsolation';

export interface StructuredNarrative {
  semanticChunks: SemanticChunk[];
  timeline: {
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
  problemsOrNeeds: string[];
  actionsTaken: string[];
  desiredOutcomes: string[];
  localIntents: string[];
  globalObjective: string;
  narrativeArc: {
    initialSituation: string;
    centralChallenge: string;
    turningPoint: string;
    resolutionState: string;
  };
}

/**
 * Splits text into coherent semantic paragraphs or sliding windows.
 */
function splitIntoParagraphs(text: string): string[] {
  const rawBlocks = text
    .split(/\n\s*\n/)
    .map(p => p.trim())
    .filter(p => p.length > 10);

  if (rawBlocks.length >= 2) {
    return rawBlocks;
  }

  // Fallback: sentence-based sliding window of ~2-3 sentences each
  const sentences = text
    .replace(/([.?!])\s+(?=[A-Z0-9])/g, '$1|')
    .split('|')
    .map(s => s.trim())
    .filter(s => s.length > 5);

  if (sentences.length <= 4) {
    return sentences.length > 0 ? [sentences.join(' ')] : [text];
  }

  const chunks: string[] = [];
  const chunkSize = Math.max(2, Math.ceil(sentences.length / 4));
  for (let i = 0; i < sentences.length; i += chunkSize) {
    chunks.push(sentences.slice(i, i + chunkSize).join(' '));
  }
  return chunks;
}

/**
 * Extracts entities, actions, problems, and outcomes dynamically from document text.
 */
export function extractStructuredNarrative(documentText: string, domain: string): StructuredNarrative {
  const paragraphs = splitIntoParagraphs(documentText);
  const totalChunks = paragraphs.length;
  const semanticChunks: SemanticChunk[] = [];
  const lowerDoc = documentText.toLowerCase();
  
  const allEntities = {
    persons: new Set<string>(),
    organizations: new Set<string>(),
    locations: new Set<string>(),
    concepts: new Set<string>()
  };

  const allProblems: string[] = [];
  const allActions: string[] = [];
  const allOutcomes: string[] = [];
  const allLocalIntents: string[] = [];

  // Global topic cues for dynamic inference
  const isScholarship = (domain === 'Education' || /\b(scholarship|financial aid|tuition)\b/i.test(documentText)) && 
    /\b(scholarship|financial aid|tuition|tuition fees|financial hardship|fellowship|grants?|student aid)\b/i.test(documentText);
  const isRiversideOrPark = (domain === 'Community Development' || /\b(riverside|riverfront)\b/i.test(documentText)) &&
    /\b(riverside|riverfront|river\b|park|cleanup|trail|restoration|tree planting|waterway)\b/i.test(documentText);
  const isLibrary = (domain === 'Community Development') && 
    /\b(library|reading room)\b/i.test(documentText) && 
    !isScholarship;

  paragraphs.forEach((chunkText, idx) => {
    const position = Math.round(((idx + 1) / totalChunks) * 100) / 100;
    const lower = chunkText.toLowerCase();

    // 1. Entities Extraction
    const persons: string[] = [];
    const orgs: string[] = [];
    const locs: string[] = [];
    const concepts: string[] = [];

    const personMatches = chunkText.match(/\b(student|students|applicant|candidate|children|kids|volunteers?|patient|physician|doctor|manager|landlord|tenant|supervisor|author|mentor|family)\b/gi);
    if (personMatches) {
      personMatches.forEach(m => {
        const lowerM = m.toLowerCase();
        persons.push(lowerM);
        allEntities.persons.add(lowerM);
      });
    }

    const orgMatches = chunkText.match(/\b(university|college|committee|board|foundation|department|school|library|hospital|clinic|association|council|company|center|alliance|service)\b/gi);
    if (orgMatches) {
      orgMatches.forEach(m => {
        const lowerM = m.toLowerCase();
        orgs.push(lowerM);
        allEntities.organizations.add(lowerM);
      });
    }

    const locMatches = chunkText.match(/\b(campus|riverside|riverbank|park|neighborhood|community|room|building|space|venue|basement|city|hall|apartment|facility)\b/gi);
    if (locMatches) {
      locMatches.forEach(m => {
        const lowerM = m.toLowerCase();
        locs.push(lowerM);
        allEntities.locations.add(lowerM);
      });
    }

    const conceptMatches = chunkText.match(/\b(scholarship|tuition|academic excellence|financial hardship|cleanup|restoration|donations?|books?|symptoms?|outage|arbitration|lease|flight)\b/gi);
    if (conceptMatches) {
      conceptMatches.forEach(m => {
        const lowerM = m.toLowerCase();
        concepts.push(lowerM);
        allEntities.concepts.add(lowerM);
      });
    }

    // 2. Dynamic Problem or Need Detection
    let problemOrNeed = 'General coordination and operational requirements';
    if (isScholarship) {
      if (lower.includes('tuition') || lower.includes('afford') || lower.includes('hardship') || lower.includes('cost') || lower.includes('financial')) {
        problemOrNeed = 'Financial barriers and tuition costs impeding academic pursuit';
      } else {
        problemOrNeed = 'Meeting formal scholarship eligibility and application criteria';
      }
    } else if (isRiversideOrPark) {
      if (lower.includes('debris') || lower.includes('pollution') || lower.includes('trash') || lower.includes('overgrown') || lower.includes('neglect')) {
        problemOrNeed = 'Environmental degradation and accumulated debris along the riverfront';
      } else {
        problemOrNeed = 'Coordinating neighborhood volunteer labor and conservation equipment';
      }
    } else if (isLibrary) {
      if (lower.includes('space') || lower.includes('rent') || lower.includes('cost') || lower.includes('difficult')) {
        problemOrNeed = 'Logistical constraint regarding finding suitable physical space for the reading room';
      } else {
        problemOrNeed = 'Gathering sufficient book donations and volunteer hours';
      }
    } else if (lower.includes('symptom') || lower.includes('pain') || lower.includes('discomfort') || lower.includes('fatigue')) {
      problemOrNeed = 'Unresolved medical symptoms and lack of definitive diagnostic clarity';
    } else if (lower.includes('outage') || lower.includes('downtime') || lower.includes('timeout') || lower.includes('latency')) {
      problemOrNeed = 'Severe system downtime disrupting customer transactions';
    } else if (lower.includes('retaliat') || lower.includes('withheld') || lower.includes('discrepancy')) {
      problemOrNeed = 'Irregular administrative retaliation or compensation discrepancy';
    } else if (lower.includes('breach') || lower.includes('default') || lower.includes('delay')) {
      problemOrNeed = 'Unfulfilled contractual covenants and operational delivery default';
    }
    allProblems.push(problemOrNeed);

    // 3. Dynamic Action Taken Detection
    let actionTaken = 'Author outlined proactive steps to address the primary objective';
    if (isScholarship) {
      if (lower.includes('apply') || lower.includes('application') || lower.includes('submit') || lower.includes('essay')) {
        actionTaken = 'Prepared comprehensive scholarship application and personal academic statement';
      } else if (lower.includes('gpa') || lower.includes('grade') || lower.includes('honor') || lower.includes('study')) {
        actionTaken = 'Demonstrated academic dedication, high GPA, and commitment to studies';
      } else {
        actionTaken = 'Requested scholarship consideration and financial aid guidance';
      }
    } else if (isRiversideOrPark) {
      if (lower.includes('clean') || lower.includes('trash') || lower.includes('bag') || lower.includes('waste')) {
        actionTaken = 'Organized volunteer cleanup crews to remove riverfront debris and waste';
      } else if (lower.includes('plant') || lower.includes('tree') || lower.includes('trail') || lower.includes('restore')) {
        actionTaken = 'Planted native vegetation and restored public riverfront trails';
      } else {
        actionTaken = 'Coordinated community volunteers for the riverside revitalization initiative';
      }
    } else if (isLibrary) {
      if (lower.includes('donat') || lower.includes('book') || lower.includes('collected')) {
        actionTaken = 'Collected book donations and coordinated volunteer support';
      } else if (lower.includes('open') || lower.includes('launch') || lower.includes('shelf')) {
        actionTaken = 'Set up shelving, organized books, and launched community library';
      } else {
        actionTaken = 'Secured physical space and established reading area for children';
      }
    } else if (lower.includes('request') || lower.includes('referral') || lower.includes('consult')) {
      actionTaken = 'Submitted formal request for specialized referral and diagnostic review';
    } else if (lower.includes('notice') || lower.includes('cure') || lower.includes('arbitrat')) {
      actionTaken = 'Issued formal notice with strict deadline for contractual compliance';
    }
    allActions.push(actionTaken);

    // 4. Emotional Evidence
    const emotionalWords: string[] = [];
    const emotionCues = [
      'happy', 'satisfaction', 'joy', 'proud', 'excited', 'relieved', 'grateful', 
      'anxious', 'worried', 'nervous', 'struggled', 'frustrated', 'exhausted',
      'determined', 'hopeful', 'pleased', 'thrilled', 'delighted', 'honored',
      'eager', 'dedicated', 'concerned', 'earnest'
    ];
    for (const cue of emotionCues) {
      if (lower.includes(cue)) {
        emotionalWords.push(cue);
      }
    }

    // 5. Desired Outcome & Result
    let desiredOutcome = 'Advance toward successful resolution of primary need';
    let result = 'Step accomplished toward global objective';
    if (idx === 0) {
      desiredOutcome = isScholarship 
        ? 'Establish academic background and articulate financial need'
        : isRiversideOrPark 
          ? 'Mobilize neighborhood residents and outline riverfront renewal goals'
          : 'Establish initial vision and rally foundational stakeholder support';
      result = 'Initial context presented and core priorities communicated';
    } else if (idx === totalChunks - 1) {
      desiredOutcome = isScholarship
        ? 'Attain scholarship approval to fund university enrollment and degree completion'
        : isRiversideOrPark
          ? 'Complete environmental cleanup and restore public access to vibrant riverfront'
          : 'Attain durable completion and deliver lasting positive outcome';
      result = 'Culminating stage reached with clear demonstration of commitment and purpose';
    }
    allOutcomes.push(desiredOutcome);

    // 6. Local Intent
    let localIntent = 'Narrative progression and contextual grounding';
    if (idx === 0) {
      localIntent = isScholarship
        ? 'Introducing applicant background and academic aspirations'
        : isRiversideOrPark
          ? 'Announcing the riverfront renewal project and calling for community volunteers'
          : 'Setting initiative background and establishing initial intent';
    } else if (lower.includes('difficult') || lower.includes('obstacle') || lower.includes('struggle') || lower.includes('barrier')) {
      localIntent = 'Documenting challenges and structural obstacles encountered';
    } else if (idx === totalChunks - 1) {
      localIntent = isScholarship
        ? 'Expressing sincere gratitude and respectfully requesting committee favorable decision'
        : isRiversideOrPark
          ? 'Celebrating community transformation of the riverfront and ongoing stewardship'
          : 'Sharing final milestone culmination and positive outcome';
    }
    allLocalIntents.push(localIntent);

    // 7. Main Event Summary
    let mainEvent = `Phase ${idx + 1} narrative milestone`;
    const firstSentence = chunkText.split(/[.?!]/)[0]?.trim();
    if (firstSentence && firstSentence.length > 20 && firstSentence.length < 120) {
      mainEvent = firstSentence;
    } else if (isScholarship) {
      mainEvent = idx === 0 
        ? 'Academic background and personal background introduction'
        : idx === totalChunks - 1
          ? 'Formal scholarship aid request and long-term academic vision'
          : 'Overcoming obstacles and maintaining academic excellence';
    } else if (isRiversideOrPark) {
      mainEvent = idx === 0
        ? 'Initiation of the riverside conservation and renewal campaign'
        : idx === totalChunks - 1
          ? 'Celebration of revitalized riverfront space and renewed parkland'
          : 'Mobilizing community cleanup operations and native replanting';
    } else if (isLibrary) {
      mainEvent = idx === 0
        ? 'Conceiving community library and collecting book donations'
        : idx === totalChunks - 1
          ? 'Grand opening of reading room for local children'
          : 'Resolving space constraints and assembling volunteer team';
    }

    semanticChunks.push({
      chunk_id: generateUniqueId('chunk'),
      position,
      text: chunkText.slice(0, 300) + (chunkText.length > 300 ? '...' : ''),
      main_event: mainEvent,
      entities: [...persons, ...orgs, ...locs, ...concepts],
      problem_or_need: problemOrNeed,
      action_taken: actionTaken,
      reason_for_action: 'To advance the author core objective and overcome practical barriers',
      desired_outcome: desiredOutcome,
      result: result,
      emotional_evidence: emotionalWords,
      local_intent: localIntent
    });
  });

  // Dynamic Timeline representation
  const timeline = [
    {
      stage: 'Phase 1: Initiation & Context',
      description: semanticChunks[0]?.main_event || 'Core motivation and initial situation established',
      impact: 'Articulated core purpose and rallied necessary focus'
    },
    {
      stage: 'Phase 2: Challenge & Effort',
      description: semanticChunks[1]?.main_event || semanticChunks[0]?.problem_or_need || 'Addressed underlying hurdles and demonstrated effort',
      impact: 'Confronted constraints through sustained determination'
    },
    {
      stage: 'Phase 3: Execution & Coordination',
      description: semanticChunks[2]?.main_event || semanticChunks[Math.min(2, totalChunks - 1)]?.action_taken || 'Mobilized resources and implemented key actions',
      impact: 'Turned vision and effort into concrete progress'
    },
    {
      stage: 'Phase 4: Culmination & Forward Outlook',
      description: semanticChunks[totalChunks - 1]?.main_event || 'Final milestone reached and future aspirations articulated',
      impact: 'Concluded with clear purpose and positive impact'
    }
  ];

  // Dynamic Global Objective Formulation
  let globalObjective = 'Author sought to achieve a positive, goal-oriented outcome through structured effort.';
  if (isScholarship) {
    globalObjective = 'Attain academic scholarship and financial aid funding to support university education and overcome tuition hurdles.';
  } else if (isRiversideOrPark) {
    globalObjective = 'Revitalize and clean up the public riverfront area through volunteer mobilization and environmental restoration.';
  } else if (isLibrary) {
    globalObjective = 'Establish an accessible community reading room for local children by rallying neighborhood volunteers and book donations.';
  } else if (domain === 'Medical & Health') {
    globalObjective = 'Attain definitive clinical diagnosis and specialist therapeutic clarity for persistent symptoms.';
  } else if (domain === 'Customer Support') {
    globalObjective = 'Secure technical remediation, platform stability, and service credits for severe infrastructure downtime.';
  } else if (domain === 'HR & Workplace') {
    globalObjective = 'Demand formal independent review and correction of retaliatory management actions and withheld compensation.';
  } else if (domain === 'Legal & Contract') {
    globalObjective = 'Enforce contractual supply covenants and preserve formal legal remedies under default notice.';
  } else if (domain === 'Banking & Finance') {
    globalObjective = 'Investigate unauthorized financial transactions and secure prompt ledger correction and funds reimbursement.';
  } else if (domain === 'Housing & Real Estate') {
    globalObjective = 'Compel landlord maintenance remediation and enforce habitable residential premises under lease covenants.';
  } else if (domain === 'Travel & Transportation') {
    globalObjective = 'Obtain formal refund and mandatory delay compensation from the airline for cancelled flights and lost baggage.';
  }

  return {
    semanticChunks,
    timeline,
    entities: {
      persons: Array.from(allEntities.persons),
      organizations: Array.from(allEntities.organizations),
      locations: Array.from(allEntities.locations),
      concepts: Array.from(allEntities.concepts)
    },
    problemsOrNeeds: Array.from(new Set(allProblems)),
    actionsTaken: Array.from(new Set(allActions)),
    desiredOutcomes: Array.from(new Set(allOutcomes)),
    localIntents: allLocalIntents,
    globalObjective,
    narrativeArc: {
      initialSituation: semanticChunks[0]?.text.slice(0, 100) || '',
      centralChallenge: allProblems[0] || 'Overcoming primary operational and situational hurdles',
      turningPoint: allActions[allActions.length - 1] || 'Executing decisive action',
      resolutionState: 'Objective advanced with grounded commitment and clarity'
    }
  };
}
