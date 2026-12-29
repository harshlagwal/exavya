import { apiRequest } from "../../lib/api/client";

export type GeminiLiveLanguage = "en-IN" | "hi-IN" | "hinglish";

export type GeminiLiveSessionState =
  | "IDLE"
  | "REQUESTING_MICROPHONE"
  | "CREATING_SESSION"
  | "CONNECTING"
  | "LISTENING"
  | "THINKING"
  | "SPEAKING"
  | "RECONNECTING"
  | "COMPLETED"
  | "EXPIRED"
  | "ERROR";

export interface CreateGeminiLiveSessionResponse {
  interaction_id: string;
  auth_token: string;
  model: string;
  expires_at: string;
  max_session_seconds: number;
}

export interface GeminiLiveStatusResponse {
  enabled: boolean;
  environment: string;
  production_blocked: boolean;
  api_key_configured: boolean;
  api_key_source_conflict: boolean;
  model: string;
  max_session_seconds: number;
  sdk_version: string;
  sdk_compatible: boolean;
  api_version: string;
  base_url_override_detected: boolean;
  available: boolean;
  message: string;
}

export interface GeminiTranscriptEntry {
  id: string;
  role: "user" | "model";
  text: string;
  isFinal: boolean;
}

export const GEMINI_LIVE_GREETINGS: Record<GeminiLiveLanguage, string> = {
  "en-IN": "Greet the candidate warmly and ask a concise opening interview question in English.",
  "hi-IN": "उम्मीदवार का स्वागत करें और हिंदी में एक सरल प्रारंभिक इंटरव्यू प्रश्न पूछें।",
  hinglish:
    "Candidate ko warm Hinglish me greet karein aur ek natural opening interview question poochein.",
};

export async function getGeminiLiveStatus(): Promise<GeminiLiveStatusResponse> {
  return apiRequest<GeminiLiveStatusResponse>("/dev/gemini-live/status");
}

export async function createGeminiLiveSession(
  language: GeminiLiveLanguage,
): Promise<CreateGeminiLiveSessionResponse> {
  return apiRequest<CreateGeminiLiveSessionResponse>("/dev/gemini-live/sessions", {
    method: "POST",
    json: { language },
  });
}
