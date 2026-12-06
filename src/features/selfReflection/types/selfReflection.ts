export type SupplementRecordType =
  | "SELF_REFLECTION_SUPPLEMENT"
  | "REALITY_VERIFICATION_SUPPLEMENT";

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
  evidenceType?: string;
};

export type SelfReflectionSummary = {
  total: number;
  achieved?: number;
  partiallyAchieved?: number;
  notAchieved?: number;
  uncertain?: number;
  reportedPresent?: number;
  reportedAbsent?: number;
  unknown?: number;
};

export type RealityScenarioAssessment = {
  scenarioId: string;
  scenarioName: string;
  realityStatus: string;
  symbolicDiscrimination: string;
};

export type RealityAdditionalScenario = {
  scenarioId: string;
  registrationSource: string;
  scenarioName: string;
  status: string;
  causalityEstablished: boolean;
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
  recordType: SupplementRecordType;
  assessmentDate: string;
  assessmentStage: string;
  dataSource: string;
  independentlyVerified: boolean;
  researchDirection: string | null;
  primaryResearchDirection?: string | null;
  secondaryResearchDirections?: string[];
  window?: SelfReflectionWindowSnapshot | null;
  criteria: SelfReflectionCriterion[];
  summary?: SelfReflectionSummary | null;
  scenarioAssessment?: RealityScenarioAssessment[];
  additionalScenario?: RealityAdditionalScenario | null;
  originalAC?: SelfReflectionOriginalAcSnapshot | null;
  relatedObservations: string[];
  provisionalInterpretation: string;
  realityConclusion?: string;
  limitations: string[];
  handlingRecommendation: string;
  contentFingerprint: string;
  createdAt: string;
};

export type SelfReflectionDraftInput = Omit<
  SelfReflectionSupplement,
  "supplementId" | "schemaVersion" | "contentFingerprint" | "createdAt"
>;
