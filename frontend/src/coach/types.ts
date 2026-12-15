export type Engine = {
  configured: boolean;
  provider: string;
  model: string;
  mode: string;
  message: string;
};
export type Node = {
  id: string;
  label: string;
  focus: string;
  sourceQuote: string;
  question: string;
  status: string;
  source: string;
  practiceCount?: number;
  lastPracticeId?: string;
  lastFeedback?: string;
  lastSource?: string;
};
export type GapAnalysis = {
  targetRole: string;
  resumeSkills: string[];
  jdSkills: string[];
  matchedSkills: { skill: string; evidence: string }[];
  missingFromResume: string[];
  unquantifiedClaims: { quote: string; hint: string }[];
  matchScore: number | null;
  daysUntilInterview: number;
  countdownPlan: { window: string; focus: string; action: string }[];
  summary: string;
};
export type Plan = {
  id: string;
  target: string;
  jd: string;
  resumeText: string;
  nodes: Node[];
  gapAnalysis?: GapAnalysis;
  source: string;
  createdAt: string;
};
export type Dimension = {
  key: string;
  label: string;
  score?: number | null;
  quote: string;
  reason: string;
  status: string;
};
export type DeliveryEvaluation = {
  rubricVersion?: string;
  mode?: string;
  status?: string;
  exempt?: boolean;
  score: number | null;
  label: string;
  fluencyIndex?: number;
  impressionDelta: number;
  baselineSurge?: boolean;
  metrics?: {
    voicedCharsPerMin?: number;
    voicedMs?: number;
    totalSpeechMs?: number;
    responseLatencyMs?: number;
    longPauseCount?: number;
    severePauseCount?: number;
    maxPauseMs?: number;
    pauseRatio?: number;
    fillerCount?: number;
    stutterCount?: number;
    repairCount?: number;
    hedgingCount?: number;
    trailingFadeRatio?: number;
    energyDropCount?: number;
    pauseRatioVsBaseline?: number;
    baselineSurge?: boolean;
  };
  evidence?: string[];
};
export type Feedback = {
  calibration?: {
    method: string;
    note: string;
    changes: {
      dimension: string;
      before: number | null;
      after: number | null;
    }[];
  };
  delivery?: DeliveryEvaluation;
  source: string;
  rubricVersion: string;
  score: number | null;
  passed: boolean;
  summary: string;
  dimensions: Dimension[];
  gaps: string[];
  nextAction: string;
  nextQuestion: string;
};
export type Hint = { level: number; text: string };
export type Attempt = {
  id: string;
  questionId: string;
  question: string;
  text: string;
  hintLevel: number;
  hints: Hint[];
  feedback: Feedback;
  material: string;
  answeredAt: string;
  durationSeconds: number;
  comparison?: {
    before: string;
    after: string;
    sameQuestion: boolean;
    scoreDelta: number | null;
    beforeHintLevel: number;
    afterHintLevel: number;
    note?: string;
    dimensions?: {
      key: string;
      label: string;
      before: number | null;
      after: number | null;
      beforeQuote: string;
      afterQuote: string;
      delta: number | null;
    }[];
  };
};
export type Practice = {
  id: string;
  planId?: string;
  nodeId?: string;
  title: string;
  mode: string;
  status: string;
  answers: Attempt[];
  question: { id: string; text: string };
  node: Node;
  material?: string;
  phaseTitle?: string;
  hintLevel: number;
  hints: Hint[];
  inheritedHints?: Hint[];
  inheritedHintLevel?: number;
  original?: Attempt;
  draft: string;
  createdAt: string;
  updatedAt: string;
  questionSource: string;
  reviewItemId?: string;
  priorExposureHintLevel?: number;
};
export type Outline = {
  source: string;
  length: string;
  sections: { label: string; quote: string; note: string }[];
};
export type Story = {
  id: string;
  title: string;
  content: string;
  originalText: string;
  sourcePracticeId: string;
  sourceAttemptId: string;
  sourceQuestion: string;
  sourceMode: string;
  sourceKind?: string;
  fictional?: boolean;
  confirmed: boolean;
  outlines: Record<string, Outline>;
  createdAt: string;
};
export type Scenario = {
  level?: string;
  version?: string;
  id: string;
  title: string;
  role: string;
  tag: string;
  minutes: number;
  description: string;
  phases: { title: string; material: string; question: string }[];
};
export type Dashboard = {
  simulations?: {
    id: string;
    title: string;
    level: string;
    minutes: number;
    totalQuestions: number;
    status: string;
    answers: { id: string; answeredAt: string }[];
  }[];
  plans: Plan[];
  practices: Practice[];
  stories: Story[];
  scenarios: Scenario[];
  engine: Engine;
};
export const statusNames: Record<string, string> = {
  UNPRACTICED: "尚未练习",
  PRACTICED: "已练习 · 待评价",
  NEEDS_WORK: "继续打磨",
  ASSISTED: "提示后完成",
  INDEPENDENT: "独立完成",
  TRANSFERRED: "新情境通过",
  RECALLED: "复习达标",
};
export const modeNames: Record<string, string> = {
  DEEP_DIVE: "项目深挖",
  RETRY: "时光机重练",
  RECALL: "回忆练习",
  TRANSFER: "换题验证",
  SCENARIO: "现场挑战",
};
