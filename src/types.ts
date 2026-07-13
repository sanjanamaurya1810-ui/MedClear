export type StatusColor = "green" | "yellow" | "red";

export interface DecodedMedicine {
  name: string;
  confidenceLevel?: string;
  purpose: string;
  purposeSimplified: string;
  dosage: string;
  dosageSimplified: string;
  timing: string;
  timingSimplified: string;
  status: StatusColor;
  additionalNotes?: string;
}

export interface DecodedLabTest {
  name: string;
  confidenceLevel?: string;
  value: string;
  unit: string;
  normalRange: string;
  status: StatusColor;
  explanation: string;
  explanationSimplified: string;
}

export interface DecodedReport {
  documentType: "prescription" | "lab_report" | "consultation_note" | "unknown";
  title: string;
  date: string;
  patientName: string;
  medicines?: DecodedMedicine[];
  labTests?: DecodedLabTest[];
  risksAndInteractions?: string[];
  risksAndInteractionsSimplified?: string[];
  generalSummary: string;
  generalSummarySimplified: string;
  decodedBy?: string;
  summaryConfidence?: string;
}

export interface DecodeRequest {
  image: string; // Base64 data URL
}

export interface DecodeResponse {
  success: boolean;
  data?: DecodedReport;
  error?: string;
}
