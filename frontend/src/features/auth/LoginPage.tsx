import { type FormEvent, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AuthLayout } from "../../components/auth/AuthLayout";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { PasswordField } from "../../components/ui/PasswordField";
import { ApiClientError, apiRequest } from "../../lib/api/client";

type ForgotStep = "email" | "otp" | "password";

export function LoginPage({ staffMode = false }: { staffMode?: boolean }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const rawNext = searchParams.get("next");
  const safeNext = rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : null;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [acceptedPolicies, setAcceptedPolicies] = useState(false);

  // Candidate OTP forgot-password state
  const [forgotMode, setForgotMode] = useState(false);
  const [forgotStep, setForgotStep] = useState<ForgotStep>("email");
  const [forgotOtp, setForgotOtp] = useState("");
  const [forgotSetupToken, setForgotSetupToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);
  const [forgotMessage, setForgotMessage] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [resendCooldown]);

  const resetForgotState = () => {
    setForgotMode(false);
    setForgotStep("email");
    setForgotOtp("");
    setForgotSetupToken("");
    setNewPassword("");
    setResendCooldown(0);
  };

  const handleRequestForgotOtp = async () => {
    setError(null);
    setForgotMessage(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ message: string }>("/auth/otp/request", {
        method: "POST",
        json: { email: email.trim(), purpose: "PASSWORD_RESET" },
      });
      setForgotMessage(res.message);
      setForgotStep("otp");
      setResendCooldown(60);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to send verification code right now.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setForgotMessage(null);

    if (forgotMode) {
      if (forgotStep === "email") {
        await handleRequestForgotOtp();
        return;
      }
      setSubmitting(true);
      try {
        if (forgotStep === "otp") {
          const res = await apiRequest<{ setup_token: string; message: string }>(
            "/auth/otp/verify",
            {
              method: "POST",
              json: {
                email: email.trim(),
                purpose: "PASSWORD_RESET",
                otp: forgotOtp.trim(),
              },
            },
          );
          setForgotSetupToken(res.setup_token);
          setForgotMessage(res.message);
          setForgotStep("password");
        } else {
          const res = await apiRequest<{ message: string }>("/auth/password/complete-reset", {
            method: "POST",
            json: {
              email: email.trim(),
              setup_token: forgotSetupToken,
              new_password: newPassword,
            },
          });
          resetForgotState();
          setPassword("");
          setForgotMessage(res.message);
        }
      } catch (err) {
        setError(
          err instanceof ApiClientError
            ? err.message
            : "Unable to reset password right now. Please try again.",
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!staffMode && !acceptedPolicies) {
      setError("Please accept the Privacy Policy and Terms of Use before signing in.");
      return;
    }

    setSubmitting(true);
    try {
      if (staffMode) {
        await apiRequest("/auth/staff/login", {
          method: "POST",
          json: { email: email.trim(), password, totp_code: totpCode.trim() },
        });
        navigate("/operations/overview");
      } else {
        await apiRequest("/auth/candidates/login", {
          method: "POST",
          json: { email: email.trim(), password },
        });
        navigate(safeNext ?? "/candidate/dashboard");
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to sign in right now. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout mode={staffMode ? "staff" : "candidate"}>
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#172B4D]">
            {forgotMode
              ? "Reset your password"
              : staffMode
                ? "Staff sign in"
                : "Welcome back"}
          </h1>
          <p className="mt-1.5 text-sm sm:text-[15px] text-[#64748B]">
            {forgotMode
              ? forgotStep === "email"
                ? "Enter your candidate email to receive a 6-digit verification code."
                : forgotStep === "otp"
                  ? "Enter the 6-digit code sent to your email."
                  : "Set a new password for your candidate account."
              : staffMode
                ? "Invited staff accounts only. Authenticator or recovery code required."
                : "Sign in to continue to your assessments."}
          </p>
          {forgotMode && (
            <ol
              aria-label="Password reset progress"
              className="mt-4 flex items-center gap-2 text-xs font-medium md:hidden"
            >
              {(["email", "otp", "password"] as const).map((s, idx) => {
                const activeIdx = forgotStep === "email" ? 0 : forgotStep === "otp" ? 1 : 2;
                const isDone = idx < activeIdx;
                const isCurrent = idx === activeIdx;
                const label = s === "email" ? "Email" : s === "otp" ? "Code" : "Password";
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

        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-[#B42318]/30 bg-[#B42318]/5 px-3.5 py-2.5 text-sm text-[#B42318]"
            >
              {error}
            </div>
          )}
          {forgotMessage && (
            <div
              role="status"
              className="rounded-lg border border-[#16794A]/30 bg-[#16794A]/5 px-3.5 py-2.5 text-sm text-[#16794A]"
            >
              {forgotMessage}
            </div>
          )}

          <Input
            label="Email address"
            type="email"
            inputMode="email"
            autoComplete="email"
            required
            disabled={forgotMode && forgotStep !== "email"}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          {forgotMode && forgotStep === "otp" && (
            <>
              <Input
                label="6-digit verification code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                value={forgotOtp}
                onChange={(e) => setForgotOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="000000"
                className="max-md:text-center max-md:font-mono max-md:tracking-[0.25em]"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={resendCooldown > 0 || submitting}
                  onClick={() => void handleRequestForgotOtp()}
                  className="text-xs font-medium text-[#2563EB] hover:underline disabled:text-[#94A3B8] cursor-pointer disabled:cursor-not-allowed max-md:inline-flex max-md:min-h-[44px] max-md:items-center"
                >
                  {resendCooldown > 0 ? `Resend code (${resendCooldown}s)` : "Resend code"}
                </button>
              </div>
            </>
          )}

          {forgotMode && forgotStep === "password" && (
            <PasswordField
              label="New password"
              autoComplete="new-password"
              hint="Minimum 10 characters."
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          )}

          {!forgotMode && (
            <PasswordField
              label="Password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}

          {staffMode && !forgotMode && (
            <Input
              label="Authenticator code or recovery code"
              type="text"
              autoComplete="one-time-code"
              maxLength={20}
              required
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
              placeholder="6-digit code or XXXX-XXXX-XXXX"
            />
          )}

          {!staffMode && (
            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={() => {
                  if (forgotMode) {
                    resetForgotState();
                  } else {
                    setForgotMode(true);
                    setForgotStep("email");
                  }
                  setError(null);
                  setForgotMessage(null);
                }}
                className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer max-md:inline-flex max-md:min-h-[44px] max-md:items-center"
              >
                {forgotMode ? "Back to sign in" : "Forgot password?"}
              </button>
            </div>
          )}

          {!staffMode && !forgotMode && (
            <label className="flex items-start gap-2.5 text-xs sm:text-sm text-[#64748B] cursor-pointer max-md:min-h-[44px] max-md:items-center">
              <input
                type="checkbox"
                checked={acceptedPolicies}
                onChange={(e) => setAcceptedPolicies(e.target.checked)}
                className="mt-0.5 max-md:mt-0 h-4 w-4 max-md:h-5 max-md:w-5 shrink-0 accent-[#2563EB]"
              />
              <span>
                I accept the{" "}
                <Link to="/privacy" className="text-[#2563EB] hover:underline">
                  Privacy Policy
                </Link>{" "}
                and{" "}
                <Link to="/terms" className="text-[#2563EB] hover:underline">
                  Terms of Use
                </Link>
                .
              </span>
            </label>
          )}

          <Button type="submit" variant="primary" size="lg" disabled={submitting} className="max-md:min-h-[48px] max-md:w-full">
            {submitting
              ? "Please wait..."
              : forgotMode
                ? forgotStep === "email"
                  ? "Send verification code"
                  : forgotStep === "otp"
                    ? "Verify code"
                    : "Update password"
                : "Sign in"}
          </Button>

          {!staffMode && !forgotMode && (
            <p className="text-center text-sm text-[#64748B]">
              New to Exavya?{" "}
              <Link to="/register" className="font-medium text-[#2563EB] hover:underline">
                Create an account
              </Link>
            </p>
          )}
          {staffMode && !forgotMode && (
            <p className="text-center text-sm text-[#64748B]">
              Have a staff invitation?{" "}
              <Link
                to="/staff/accept-invite"
                className="font-medium text-[#2563EB] hover:underline"
              >
                Activate staff account
              </Link>
            </p>
          )}
        </form>
      </div>
    </AuthLayout>
  );
}
