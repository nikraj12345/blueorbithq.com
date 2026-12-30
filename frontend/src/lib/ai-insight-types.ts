export interface AdAdvice {
  verdict: 'SCALE' | 'KEEP' | 'FIX' | 'PAUSE';
  score: number;
  headline: string;
  summary: string;
  whatsWorking: string[];
  problems: { title: string; evidence: string; impact: 'HIGH' | 'MEDIUM' | 'LOW' }[];
  actions: {
    title: string;
    area: 'CREATIVE' | 'AUDIENCE' | 'FORM' | 'BUDGET' | 'PLACEMENT' | 'FOLLOW_UP';
    steps: string[];
    expectedEffect: string;
  }[];
  creativeIdeas: { headline: string; primaryText: string }[];
  watchNext: string[];
}