import { useQuery } from "@tanstack/react-query";
import { type FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AuthLayout } from "../../components/auth/AuthLayout";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { PasswordField } from "../../components/ui/PasswordField";
import { ApiClientError, apiRequest } from "../../lib/api/client";

interface InstitutionSearchItem {
  id: string;
  canonical_name: string;
  state_code: string;
}

type SignupStep = "email" | "otp" | "details" | "done";

export function RegisterPage() {
  const [step, setStep] = useState<SignupStep>("email");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [setupToken, setSetupToken] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);

  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [programme, setProgramme] = useState("");
  const [instQuery, setInstQuery] = useState("");
  const [institutionId, setInstitutionId] = useState<string | undefined>(undefined);
  const [useOtherInst, setUseOtherInst] = useState(false);
  const [otherInstName, setOtherInstName] = useState("");
  const [otherInstState, setOtherInstState] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [resendCooldown]);

  const instQueryResult = useQuery({
    queryKey: ["register-inst-search", instQuery],
    queryFn: () =>
      apiRequest<{ items: InstitutionSearchItem[] }>(
        `/institutions/search?q=${encodeURIComponent(instQuery)}&limit=8`,
      ),
    enabled:
      step === "details" &&
      !useOtherInst &&
      instQuery.trim().length >= 2 &&
      institutionId === undefined,
    retry: false,
  });

  const handleRequestOtp = async (e?: FormEvent) => {
    e?.preventDefault();
    setError(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      const resp = await apiRequest<{ message: string }>("/auth/otp/request", {
        method: "POST",
        json: { email: email.trim(), purpose: "SIGNUP" },
      });
      setInfoMsg(resp.message);
      setStep("otp");
      setResendCooldown(60);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Could not send verification code. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      const resp = await apiRequest<{
        setup_token: string;
        expires_in_seconds: number;
        message: string;
      }>("/auth/otp/verify", {
        method: "POST",
        json: { email: email.trim(), purpose: "SIGNUP", otp: otp.trim() },
      });
      setSetupToken(resp.setup_token);
      setInfoMsg(resp.message);
      setStep("details");
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Verification code is invalid or expired.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteSignup = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    if (!acceptedTerms) {
      setError("Please review and accept the Privacy Policy and Terms of Service to continue.");
      return;
    }
    if (useOtherInst) {
      if (otherInstName.trim().length < 2 || otherInstState.trim().length < 2) {
        setError("Please enter both your college name and state code (e.g. PB, DL, MH).");
        return;
      }
    } else if (instQuery.trim().length > 0 && !institutionId) {
      setError(
        "Please select your college/institution from the dropdown list, or choose 'Other' below.",
      );
      return;
    }
    setSubmitting(true);
    try {
      const resp = await apiRequest<{ message: string }>("/auth/candidates/complete-signup", {
        method: "POST",
        json: {
          email: email.trim(),
          setup_token: setupToken,
          full_name: fullName.trim(),
          password,
          consent_accepted: true,
          programme: programme.trim() || undefined,
          institution_id: useOtherInst ? undefined : institutionId,
          other_institution_name: useOtherInst ? otherInstName.trim() : undefined,
          other_institution_state: useOtherInst ? otherInstState.trim().toUpperCase() : undefined,
        },
      });
      setInfoMsg(resp.message);
      setStep("done");
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Could not complete registration. Please check your details.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout>
      <div className="flex flex-col gap-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#172B4D]">
            Create your candidate account
          </h1>
          <p className="mt-1.5 text-sm sm:text-[15px] text-[#64748B]">
            {step === "email" && "Enter your email address to receive a 6-digit verification code."}
            {step === "otp" && "Enter the 6-digit code sent to your email."}
            {step === "details" && "Set your password and complete your candidate profile."}
            {step === "done" && "Your candidate account is ready."}
          </p>
          {step !== "done" && (
            <ol
              aria-label="Registration progress"
              className="mt-4 flex items-center gap-2 text-xs font-medium md:hidden"
            >
              {(["email", "otp", "details"] as const).map((s, idx) => {
                const activeIdx = step === "email" ? 0 : step === "otp" ? 1 : 2;
                const isDone = idx < activeIdx;
                const isCurrent = idx === activeIdx;
                const label = s === "email" ? "Email" : s === "otp" ? "Verify" : "Details";
                return (
                  <li key={s} className="flex-1 flex flex-col gap-1.5">
                    <span
                      className={`h-1.5 rounded-full transition-colors ${
                        isCurrent || isDone ? "bg-[#1877F2]" : "bg-[#E2E8F0]"
                      }`}
                    />
                    <span className={isCurrent ? "text-[#172B4D] font-semibold" : "text-[#64748B]"}>
                      {idx + 1}. {label}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-[#B42318]/30 bg-[#B42318]/5 px-3.5 py-2.5 text-sm text-[#B42318]"
          >
            {error}
          </div>
        )}

        {infoMsg && step !== "done" && (
          <div
            role="status"
            className="rounded-lg border border-[#16794A]/30 bg-[#16794A]/5 px-3.5 py-2.5 text-sm text-[#16794A]"
          >
            {infoMsg}
          </div>
        )}

        {step === "done" ? (
          <div className="flex flex-col gap-4">
            <div
              role="status"
              className="rounded-lg border border-[#16794A]/30 bg-[#16794A]/5 px-4 py-3 text-sm text-[#16794A]"
            >
              {infoMsg ?? "Account created successfully. You can now sign in."}
            </div>
            <Link to="/login">
              <Button variant="primary" size="lg" className="w-full">
                Go to Sign in
              </Button>
            </Link>
          </div>
        ) : step === "email" ? (
          <form onSubmit={handleRequestOtp} className="flex flex-col gap-4" noValidate>
            <Input
              label="Email address"
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Button type="submit" variant="primary" size="lg" disabled={submitting} className="max-md:min-h-[48px] max-md:w-full">
              {submitting ? "Sending code..." : "Send verification code"}
            </Button>
          </form>
        ) : step === "otp" ? (
          <form onSubmit={handleVerifyOtp} className="flex flex-col gap-4" noValidate>
            <Input
              label="Email address"
              type="email"
              value={email}
              disabled
            />
            <Input
              label="6-digit verification code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="000000"
              className="max-md:text-center max-md:font-mono max-md:tracking-[0.25em]"
            />
            <Button type="submit" variant="primary" size="lg" disabled={submitting || otp.length !== 6} className="max-md:min-h-[48px] max-md:w-full">
              {submitting ? "Verifying..." : "Verify code"}
            </Button>
            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => {
                  setStep("email");
                  setOtp("");
                  setError(null);
                  setInfoMsg(null);
                }}
                className="text-[#64748B] hover:underline cursor-pointer max-md:inline-flex max-md:min-h-[44px] max-md:items-center"
              >
                Change email
              </button>
              <button
                type="button"
                disabled={resendCooldown > 0 || submitting}
                onClick={() => void handleRequestOtp()}
                className="font-medium text-[#2563EB] hover:underline disabled:text-[#94A3B8] cursor-pointer disabled:cursor-not-allowed max-md:inline-flex max-md:min-h-[44px] max-md:items-center"
              >
                {resendCooldown > 0 ? `Resend code (${resendCooldown}s)` : "Resend code"}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleCompleteSignup} className="flex flex-col gap-4" noValidate>
            <Input label="Verified email" type="email" value={email} disabled />

            <Input
              label="Full name"
              type="text"
              autoComplete="name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />

            <div className="space-y-2">
              {!useOtherInst ? (
                <div className="relative">
                  <Input
                    label="College / Institution (optional)"
                    type="text"
                    placeholder="Search institution name..."
                    value={instQuery}
                    onChange={(e) => {
                      setInstQuery(e.target.value);
                      setInstitutionId(undefined);
                    }}
                  />
                  {instQueryResult.data && instQueryResult.data.items.length > 0 && (
                    <ul className="mt-1 max-h-36 overflow-y-auto rounded-lg border border-[#E2E8F0] bg-white divide-y divide-[#E2E8F0] shadow-sm">
                      {instQueryResult.data.items.map((inst) => (
                        <li key={inst.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setInstitutionId(inst.id);
                              setInstQuery(inst.canonical_name);
                            }}
                            className="w-full text-left px-3 py-3 md:py-2 max-md:min-h-[44px] max-md:flex max-md:items-center text-xs sm:text-sm text-[#172033] hover:bg-[#F5F8FC] cursor-pointer"
                          >
                            {inst.canonical_name} ({inst.state_code})
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : (
                <div className="grid sm:grid-cols-3 gap-3 rounded-xl border border-[#DBEAFE] bg-[#F5F8FF] p-3">
                  <div className="sm:col-span-2">
                    <Input
                      label="College / Institution name"
                      type="text"
                      placeholder="Enter your college name"
                      value={otherInstName}
                      onChange={(e) => setOtherInstName(e.target.value)}
                      required
                    />
                  </div>
                  <Input
                    label="State code"
                    type="text"
                    maxLength={16}
                    placeholder="e.g. PB, DL"
                    value={otherInstState}
                    onChange={(e) => setOtherInstState(e.target.value.toUpperCase())}
                    required
                  />
                </div>
              )}
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setUseOtherInst((prev) => !prev);
                    setInstitutionId(undefined);
                    setInstQuery("");
                    setError(null);
                  }}
                  className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer max-md:inline-flex max-md:min-h-[44px] max-md:items-center"
                >
                  {useOtherInst
                    ? "Search official AISHE list instead"
                    : "Other — Enter my college manually"}
                </button>
              </div>
            </div>

            <Input
              label="Programme / Course (optional)"
              type="text"
              placeholder="e.g. B.Tech CSE"
              value={programme}
              onChange={(e) => setProgramme(e.target.value)}
            />

            <PasswordField
              label="Set password"
              autoComplete="new-password"
              hint="Minimum 10 characters."
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />

            <label className="flex items-start gap-2.5 text-xs sm:text-sm text-[#64748B] cursor-pointer max-md:min-h-[44px] max-md:items-center">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                className="mt-0.5 max-md:mt-0 h-4 w-4 max-md:h-5 max-md:w-5 shrink-0 accent-[#2563EB]"
              />
              <span>
                I acknowledge the{" "}
                <Link to="/privacy" className="text-[#2563EB] hover:underline">
                  Privacy Policy
                </Link>{" "}
                and{" "}
                <Link to="/terms" className="text-[#2563EB] hover:underline">
                  Terms of Service
                </Link>
                .
              </span>
            </label>

            <Button type="submit" variant="primary" size="lg" disabled={submitting} className="max-md:min-h-[48px] max-md:w-full">
              {submitting ? "Creating account..." : "Create account"}
            </Button>
          </form>
        )}

        {step !== "done" && (
          <p className="text-center text-sm text-[#64748B]">
            Already have an account?{" "}
            <Link to="/login" className="font-medium text-[#2563EB] hover:underline">
              Sign in
            </Link>
          </p>
        )}
      </div>
    </AuthLayout>
  );
}
