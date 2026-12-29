export type InterviewLanguage = "en-IN" | "hi-IN";
export type LiveVoiceLanguage = "en-IN" | "hi-IN" | "hinglish";

export interface LiveSessionResponse {
  interaction_id: string;
  auth_token: string;
  model: string;
  expires_at: string;
  max_session_seconds: number;
  greeting_prompt: string;
}

export interface LiveTranscriptTurn {
  speaker: "user" | "model";
  text: string;
}

export interface CompleteLiveInterviewPayload {
  turns: LiveTranscriptTurn[];
  termination_reason: "COMPLETED" | "TIME_EXPIRED" | "PROCTORING_TERMINATED";
  proctoring_warnings: string[];
  duration_sec: number;
}

export type InterviewStatus =
  | "CREATED"
  | "RESUME_PROCESSING"
  | "READY"
  | "IN_PROGRESS"
  | "PROCESSING"
  | "AI_REVIEW_READY"
  | "STAFF_REVIEW"
  | "PUBLISHED"
  | "FAILED"
  | "CANCELLED";

export type DifficultyLevel = "basic" | "intermediate" | "role-relevant";

export type StaffDecision = "ACCEPTED" | "REJECTED" | "HOLD";

export type ResumeStatus = "NONE" | "UPLOADED" | "PROCESSING" | "ANALYSED" | "FAILED";

export type ResponseIntent =
  | "INTERVIEW_ANSWER"
  | "AUDIO_CHECK"
  | "REPEAT_QUESTION"
  | "CLARIFICATION_REQUEST"
  | "EMPTY_OR_UNCLEAR";

export interface ResumeProfile {
  discipline: string;
  education: string[];
  skills: string[];
  projects: string[];
  experience: string[];
  summary: string;
}

export interface RubricCategories {
  communication_clarity: number;
  role_knowledge: number;
  answer_accuracy: number;
  project_understanding: number;
  problem_solving: number;
  explanation_quality: number;
}

export interface InterviewQuestionItem {
  id: string;
  sequence_number: number;
  difficulty_level?: DifficultyLevel;
  question_text: string;
  audio_url: string | null;
  answer_transcript: string | null;
  duration_sec: number | null;
  created_at: string;
}

export interface InterviewReport {
  score: number;
  confidence: number;
  categories?: RubricCategories | null;
  strengths: string[];
  gaps: string[];
  evidence_quotes: string[];
  uncertainty_note?: string | null;
  summary: string;
}

export interface InterviewSummary {
  id: string;
  user_id: string;
  candidate_name: string | null;
  candidate_email: string | null;
  discipline: string;
  role_title: string | null;
  language: InterviewLanguage;
  status: InterviewStatus;
  ai_score: number | null;
  final_score: number | null;
  staff_decision: StaffDecision | string | null;
  created_at: string;
  completed_at: string | null;
  published_at: string | null;
}

export interface PaginatedInterviews {
  items: InterviewSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface InterviewDetail {
  id: string;
  user_id: string;
  candidate_name: string | null;
  candidate_email: string | null;
  discipline: string;
  role_title: string | null;
  language: InterviewLanguage;
  resume_filename: string | null;
  resume_status?: ResumeStatus;
  resume_profile?: ResumeProfile | null;
  consent_accepted?: boolean;
  status: InterviewStatus;
  error_message?: string | null;
  questions: InterviewQuestionItem[];
  ai_score: number | null;
  score_confidence: number | null;
  evaluation_version?: number;
  ai_report: InterviewReport | null;
  final_score: number | null;
  staff_decision: StaffDecision | string | null;
  staff_feedback: string | null;
  started_at: string | null;
  completed_at: string | null;
  published_at: string | null;
  created_at: string;
}

export interface ResumeUploadResponse {
  id: string;
  status: InterviewStatus;
  discipline: string;
  resume_filename: string | null;
  resume_status?: ResumeStatus;
  resume_summary: string;
  resume_profile?: ResumeProfile | null;
}

export interface ResumeAnalyzePreviewResponse {
  discipline: string;
  resume_filename: string;
  resume_status: ResumeStatus;
  resume_summary: string;
  resume_profile: ResumeProfile;
}

export interface WSTicketResponse {
  ticket: string;
  expires_in_seconds: number;
}

export interface NextTurnResponse {
  status: InterviewStatus;
  completed: boolean;
  response_intent?: ResponseIntent;
  consumed_question?: boolean;
  assistant_message?: string | null;
  assistant_audio_url?: string | null;
  next_question: InterviewQuestionItem | null;
  ai_report: InterviewReport | null;
}
