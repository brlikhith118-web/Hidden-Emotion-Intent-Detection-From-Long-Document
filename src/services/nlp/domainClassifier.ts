/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { DocumentDomain } from '../../types';

export interface DomainClassificationResult {
  domain: DocumentDomain;
  confidence: number;
  evidenceKeywords: string[];
  secondaryDomain?: DocumentDomain;
  allScores: Record<string, number>;
}

interface DomainRule {
  domain: DocumentDomain;
  primaryKeywords: RegExp[];
  contextPhrases: string[];
  negativeKeywords?: RegExp[];
  weight: number;
}

const DOMAIN_RULES: DomainRule[] = [
  {
    domain: 'Community Development',
    primaryKeywords: [
      /\bcommunity\b/i,
      /\blibrary\b/i,
      /\bvolunteers?\b/i,
      /\bvolunteer(ing|ed)?\b/i,
      /\bneighborhood\b/i,
      /\bdonations?\b/i,
      /\bbook donations?\b/i,
      /\bbook drive\b/i,
      /\breading room\b/i,
      /\bcivic\b/i,
      /\bcommunity center\b/i,
      /\bpublic space\b/i,
      /\bnonprofit\b/i,
      /\boutreach\b/i,
      /\briverside\b/i,
      /\briverfront\b/i,
      /\brenewal\b/i,
      /\brestoration\b/i,
      /\bcleanup\b/i,
      /\bpark\b/i,
      /\burban renewal\b/i,
      /\benvironmental stewardship\b/i
    ],
    contextPhrases: [
      'community library',
      'book donation',
      'volunteer coordination',
      'suitable space',
      'opening day',
      'reading room',
      'community support',
      'riverside renewal',
      'park restoration',
      'river cleanup',
      'community initiative',
      'urban revitalization'
    ],
    weight: 1.4
  },
  {
    domain: 'Education',
    primaryKeywords: [
      /\bschools?\b/i,
      /\bstudents?\b/i,
      /\bteachers?\b/i,
      /\bprofessors?\b/i,
      /\bfaculty\b/i,
      /\bcurriculum\b/i,
      /\bclassrooms?\b/i,
      /\bacademic\b/i,
      /\bexams?\b/i,
      /\bhomework\b/i,
      /\bsyllabus\b/i,
      /\btuition\b/i,
      /\buniversity\b/i,
      /\bcolleges?\b/i,
      /\bgrades?\b/i,
      /\bpedagogy\b/i,
      /\bscholarships?\b/i,
      /\bfinancial aid\b/i,
      /\bgrants?\b/i,
      /\bfellowships?\b/i,
      /\badmissions?\b/i,
      /\bgpa\b/i,
      /\btranscripts?\b/i,
      /\bmatriculation\b/i,
      /\btextbooks?\b/i,
      /\bhonors?\b/i,
      /\bdegree\b/i
    ],
    contextPhrases: [
      'academic achievement',
      'school district',
      'lesson plan',
      'course syllabus',
      'exam score',
      'student performance',
      'scholarship application',
      'financial aid',
      'tuition assistance',
      'academic scholarship',
      'university admission',
      'merit scholarship',
      'need-based grant',
      'tuition fees',
      'financial hardship',
      'scholarship committee',
      'academic year'
    ],
    weight: 1.3
  },
  {
    domain: 'HR & Workplace',
    primaryKeywords: [
      /\b(human resources|people operations|employee relations)\b/i,
      /\bperformance review\b/i,
      /\bperformance improvement plan\b/i,
      /\bpip\b/i,
      /\bwhistleblower\b/i,
      /\bretaliation\b/i,
      /\bseverance\b/i,
      /\bbonus freeze\b/i,
      /\bwrongful termination\b/i,
      /\bhostile work environment\b/i,
      /\bvesting tranche\b/i,
      /\bmanagerial conduct\b/i,
      /\blabor board\b/i
    ],
    contextPhrases: [
      'performance review',
      'performance rating',
      'stock vesting',
      'protected disclosure',
      'retaliatory reporting',
      'withheld compensation'
    ],
    // Must NOT match general words like 'children', 'through', 'three'
    weight: 1.5
  },
  {
    domain: 'Medical & Health',
    primaryKeywords: [
      /\boncology\b/i,
      /\bchemotherapy\b/i,
      /\bphysicians?\b/i,
      /\bclinical\b/i,
      /\bsymptoms?\b/i,
      /\bdiagnostic\b/i,
      /\bpatients?\b/i,
      /\bmedical\b/i,
      /\bhealthcare\b/i,
      /\btherapeutics?\b/i,
      /\bprescription\b/i,
      /\bhospitals?\b/i,
      /\bprognosis\b/i
    ],
    contextPhrases: [
      'clinical symptom',
      'tertiary specialist',
      'diagnostic imaging',
      'oncology consultation',
      'medical records'
    ],
    weight: 1.3
  },
  {
    domain: 'Customer Support',
    primaryKeywords: [
      /\boutages?\b/i,
      /\bsla\b/i,
      /\bcluster\b/i,
      /\blatency\b/i,
      /\btickets?\b/i,
      /\bcheckout timeouts?\b/i,
      /\bdowntime\b/i,
      /\bhelpdesk\b/i,
      /\bcustomer support\b/i,
      /\brefund requests?\b/i,
      /\bunreachability\b/i
    ],
    contextPhrases: [
      'customer support',
      'service level agreement',
      'cluster latency',
      'system downtime',
      'ticket number'
    ],
    weight: 1.3
  },
  {
    domain: 'Legal & Contract',
    primaryKeywords: [
      /\barbitration\b/i,
      /\bdefault notice\b/i,
      /\bcovenants?\b/i,
      /\bmaster services agreement\b/i,
      /\bbreach of contract\b/i,
      /\bcure period\b/i,
      /\bliquidated damages\b/i,
      /\blitigation\b/i,
      /\bescrow\b/i,
      /\bjurisdiction\b/i
    ],
    contextPhrases: [
      'notice of default',
      'cure period',
      'binding arbitration',
      'breach of covenant',
      'master services agreement'
    ],
    weight: 1.4
  },
  {
    domain: 'Banking & Finance',
    primaryKeywords: [
      /\bbank(ing)?\b/i,
      /\bunauthorized transactions?\b/i,
      /\bwire transfers?\b/i,
      /\bchargebacks?\b/i,
      /\boverdraft\b/i,
      /\bledgers?\b/i,
      /\bfinancial statement\b/i,
      /\binterest rate\b/i,
      /\bpayroll correction\b/i,
      /\bcredit card fraud\b/i
    ],
    contextPhrases: [
      'unauthorized transaction',
      'bank statement',
      'wire transfer',
      'payroll discrepancy',
      'account balance'
    ],
    weight: 1.3
  },
  {
    domain: 'Housing & Real Estate',
    primaryKeywords: [
      /\btenants?\b/i,
      /\blandlords?\b/i,
      /\bleases?\b/i,
      /\brent(al)?\b/i,
      /\beviction\b/i,
      /\bsecurity deposits?\b/i,
      /\bapartments?\b/i,
      /\bpremises\b/i,
      /\bproperty manag(er|ement)\b/i,
      /\bmaintenance request\b/i
    ],
    contextPhrases: [
      'rental lease',
      'security deposit',
      'landlord notice',
      'apartment maintenance',
      'tenant rights'
    ],
    weight: 1.3
  },
  {
    domain: 'Travel & Transportation',
    primaryKeywords: [
      /\bflights?\b/i,
      /\bairlines?\b/i,
      /\bluggages?\b/i,
      /\bbaggage\b/i,
      /\bboarding pass\b/i,
      /\bhotel reservations?\b/i,
      /\bitinerary\b/i,
      /\bcancelled flight\b/i,
      /\bairport\b/i,
      /\blayover\b/i
    ],
    contextPhrases: [
      'flight cancellation',
      'baggage claim',
      'boarding pass',
      'travel delay',
      'hotel booking'
    ],
    weight: 1.3
  },
  {
    domain: 'Personal Experiences',
    primaryKeywords: [
      /\bmemoir\b/i,
      /\bchildhood memories\b/i,
      /\breflections?\b/i,
      /\bpersonal journey\b/i,
      /\bgratitude journal\b/i,
      /\bfamily history\b/i
    ],
    contextPhrases: [
      'personal experience',
      'looking back on my life',
      'cherished memory',
      'personal growth'
    ],
    weight: 1.0
  }
];

export function classifyDocumentDomain(text: string): DomainClassificationResult {
  const normalized = text.toLowerCase();
  const allScores: Record<string, number> = {};
  const evidenceMap: Record<string, string[]> = {};

  for (const rule of DOMAIN_RULES) {
    let score = 0;
    const matchedEvidence: string[] = [];

    // Match exact regex keywords
    for (const kwRegex of rule.primaryKeywords) {
      const matches = normalized.match(kwRegex);
      if (matches) {
        score += matches.length * 2.0;
        matchedEvidence.push(matches[0]);
      }
    }

    // Match contextual multi-word phrases
    for (const phrase of rule.contextPhrases) {
      if (normalized.includes(phrase)) {
        score += 4.0;
        matchedEvidence.push(phrase);
      }
    }

    // Negative suppression
    if (rule.negativeKeywords) {
      for (const negRegex of rule.negativeKeywords) {
        if (negRegex.test(normalized)) {
          score *= 0.5;
        }
      }
    }

    allScores[rule.domain] = Math.round(score * rule.weight * 10) / 10;
    evidenceMap[rule.domain] = Array.from(new Set(matchedEvidence));
  }

  // Sort domains by score
  const sorted = Object.entries(allScores).sort((a, b) => b[1] - a[1]);
  const [topDomainName, topScore] = sorted[0];

  if (topScore < 2.0) {
    return {
      domain: 'General Communication',
      confidence: 65.0,
      evidenceKeywords: [],
      allScores
    };
  }

  const topDomain = topDomainName as DocumentDomain;
  const secondary = sorted[1] && sorted[1][1] > 2.0 ? (sorted[1][0] as DocumentDomain) : undefined;
  
  // Calibrated confidence based on lead margin over runner up
  const margin = sorted[1] ? topScore - sorted[1][1] : topScore;
  const confidence = Math.min(97.5, Math.max(68.0, 72.0 + Math.min(22, margin * 2.2)));

  return {
    domain: topDomain,
    confidence: Math.round(confidence * 10) / 10,
    evidenceKeywords: evidenceMap[topDomain] || [],
    secondaryDomain: secondary,
    allScores
  };
}
