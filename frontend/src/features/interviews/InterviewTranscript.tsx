import { Send, SkipForward } from "lucide-react";
import { Button } from "../../components/ui/Button";

interface InterviewTranscriptProps {
  micStatusLabel: "Denied" | "Granted" | "Ready";
  isListening: boolean;
  assistantNotice: string | null;
  questionSequence: number;
  transcriptInput: string;
  onTranscriptChange: (value: string) => void;
  isSubmitting: boolean;
  onSubmit: () => void;
  onPass?: () => void;
}

export function InterviewTranscript({
  micStatusLabel,
  isListening,
  assistantNotice,
  questionSequence,
  transcriptInput,
  onTranscriptChange,
  isSubmitting,
  onSubmit,
  onPass,
}: InterviewTranscriptProps) {
  return (
    <div className="lg:col-span-8 flex flex-col justify-between space-y-3">
      <div className="rounded-xl border border-[#DBEAFE] bg-[#F5F8FF] px-3.5 py-2.5 text-xs text-[#172B4D] space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold">
            Voice Flow: 1. Click Speak Answer → 2. Wait for Listening → 3. Speak → 4. Review → 5. Submit Answer
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full bg-white px-2 py-0.5 border border-[#CBD5E1] text-[11px]">
              Mic: {micStatusLabel}
            </span>
            <span className="rounded-full bg-white px-2 py-0.5 border border-[#CBD5E1] text-[11px]">
              Capture: {isListening ? "Listening" : "Idle"}
            </span>
            <span className="rounded-full bg-white px-2 py-0.5 border border-[#CBD5E1] text-[11px]">
              Input: {isListening ? "Live Captions Active" : "Typed Fallback Ready"}
            </span>
          </div>
        </div>
      </div>

      {assistantNotice && (
        <div
          role="status"
          className="rounded-xl border border-[#93C5FD] bg-[#EFF6FF] px-3.5 py-2.5 text-xs text-[#1E3A8A]"
        >
          <span className="font-semibold">
            Exavya AI (Question #{questionSequence} active):{" "}
          </span>
          <span>{assistantNotice}</span>
        </div>
      )}

      <div>
        <label
          htmlFor="interview-transcript"
          className="block text-xs font-semibold uppercase tracking-wider text-[#5F6368] mb-1.5"
        >
          Live Captions &amp; Editable Transcript
        </label>
        <textarea
          id="interview-transcript"
          rows={4}
          value={transcriptInput}
          onChange={(e) => onTranscriptChange(e.target.value)}
          placeholder="Click 'Speak Answer' and wait for Listening, or type your response in English, Hindi, or Hinglish..."
          className="w-full rounded-xl border border-[#CBD5E1] bg-white p-3.5 text-sm text-[#172B4D] focus:border-[#1877F2] focus:outline-none"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        {onPass ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="whitespace-nowrap shrink-0"
            disabled={isSubmitting}
            onClick={onPass}
          >
            <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Pass Question</span>
          </Button>
        ) : (
          <span />
        )}

        <Button
          type="button"
          variant="primary"
          size="md"
          className="whitespace-nowrap shrink-0"
          disabled={!transcriptInput.trim() || isSubmitting}
          onClick={onSubmit}
        >
          <span>{isSubmitting ? "Thinking..." : "Submit Answer"}</span>
          <Send className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
