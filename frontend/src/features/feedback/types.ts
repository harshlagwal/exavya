export type FeedbackTargetType = "EXAM" | "INTERVIEW";
export type DisplayNameMode = "FIRST_NAME" | "VERIFIED";
export type ModerationStatus = "PENDING" | "APPROVED" | "HIDDEN";
export type HideReasonCategory = "ABUSE" | "SPAM" | "PERSONAL_INFO" | "IRRELEVANT";
export type ModerationAction = "APPROVE" | "HIDE" | "UNPUBLISH";

export interface CandidateFeedback {
  id: string;
  target_type: FeedbackTargetType;
  target_id: string;
  overall_rating: number;
  sub_rating_1: number | null;
  sub_rating_2: number | null;
  sub_rating_3: number | null;
  comment: string | null;
  publish_permission: boolean;
  display_name_mode: DisplayNameMode;
  moderation_status: ModerationStatus;
  created_at: string;
}

export interface StaffFeedbackItem {
  id: string;
  target_type: FeedbackTargetType;
  overall_rating: number;
  sub_rating_1: number | null;
  sub_rating_2: number | null;
  sub_rating_3: number | null;
  comment: string | null;
  contains_pii: boolean;
  publish_permission: boolean;
  moderation_status: ModerationStatus;
  moderation_reason: HideReasonCategory | null;
  created_at: string;
  moderated_at: string | null;
}

export interface RatingBucket {
  rating: number;
  count: number;
}

export interface StaffFeedbackSummary {
  average_rating: number;
  total_ratings: number;
  distinct_candidates: number;
  distribution: RatingBucket[];
  items: StaffFeedbackItem[];
  total_filtered: number;
}

export interface PublicReviewItem {
  display_label: string;
  target_type: FeedbackTargetType;
  overall_rating: number;
  comment: string;
  created_at: string;
}

export interface PublicFeedbackSummary {
  visible: boolean;
  average_rating: number;
  total_ratings: number;
  distinct_candidates: number;
  reviews: PublicReviewItem[];
  has_more: boolean;
}

export const RATING_OPTIONS = [
  { value: 1, label: "Very Poor" },
  { value: 2, label: "Poor" },
  { value: 3, label: "Good" },
  { value: 4, label: "Very Good" },
  { value: 5, label: "Excellent" },
] as const;

export const HIDE_REASON_OPTIONS: Array<{ value: HideReasonCategory; label: string }> = [
  { value: "ABUSE", label: "Abuse or harassment" },
  { value: "SPAM", label: "Spam" },
  { value: "PERSONAL_INFO", label: "Personal information (email/phone/ID)" },
  { value: "IRRELEVANT", label: "Irrelevant to the platform" },
];
