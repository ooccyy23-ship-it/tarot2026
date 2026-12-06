export type SelfReflectionWindowSnapshot = {
  number: number;
  startDate: string;
  endDate: string;
  status: string;
  modified: boolean;
};

export type SelfReflectionCriterion = {
  questionOrder: number;
  content: string;
  result: string;
};

export type SelfReflectionSummary = {
  total: number;
  achieved: number;
  partiallyAchieved: number;
  notAchieved: number;
  uncertain: number;
};

export type SelfReflectionOriginalAcSnapshot = {
  "AC-F": number;
  "AC-P": number;
  "AC-N": number;
  "AC-U": number;
  "AC-X": number;
  fullCoverageRate: number | null;
  modified: boolean;
};

export type SelfReflectionSupplement = {
  supplementId: string;
  schemaVersion: 1;
  relatedObservationId: string;
  recordType: "SELF_REFLECTION_SUPPLEMENT";
  assessmentDate: string;
  assessmentStage: string;
  dataSource: string;
  independentlyVerified: boolean;
  researchDirection: string | null;
  window?: SelfReflectionWindowSnapshot | null;
  criteria: SelfReflectionCriterion[];
  summary?: SelfReflectionSummary | null;
  originalAC?: SelfReflectionOriginalAcSnapshot | null;
  relatedObservations: string[];
  provisionalInterpretation: string;
  limitations: string[];
  handlingRecommendation: string;
  contentFingerprint: string;
  createdAt: string;
};

export type SelfReflectionDraftInput = Omit<
  SelfReflectionSupplement,
  "supplementId" | "schemaVersion" | "contentFingerprint" | "createdAt"
>;
