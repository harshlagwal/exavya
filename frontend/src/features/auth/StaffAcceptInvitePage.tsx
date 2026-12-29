import { QRCodeSVG } from "qrcode.react";
import { type FormEvent, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AuthLayout } from "../../components/auth/AuthLayout";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { PasswordField } from "../../components/ui/PasswordField";
import { ApiClientError, apiRequest } from "../../lib/api/client";

export function StaffAcceptInvitePage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const isReenroll = searchParams.get("mode") === "reenroll";

  const [token, setToken] = useState(searchParams.get("token") ?? "");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState(searchParams.get("email") ?? "");
  const [password, setPassword] = useState("");
  const [totpUri, setTotpUri] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const extractSecret = (uri: string) => {
    try {
      const match = uri.match(/secret=([A-Z2-7]+)/i);
      return match ? match[1] : uri;
    } catch {
      return uri;
    }
  };

  const handleAcceptInvite = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (isReenroll) {
        const resp = await apiRequest<{ user_id: string; totp_uri: string; message: string }>(
          "/auth/staff/mfa/reenroll",
          {
            method: "POST",
            json: { token: token.trim(), email: email.trim() },
          },
        );
        setTotpUri(resp.totp_uri);
      } else {
        const resp = await apiRequest<{ user_id: string; totp_uri: string; message: string }>(
          "/auth/staff/accept-invite",
          {
            method: "POST",
            json: {
              token: token.trim(),
              display_name: displayName.trim(),
              password,
            },
          },
        );
        setTotpUri(resp.totp_uri);
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : isReenroll
            ? "Failed to redeem re-enrolment link."
            : "Failed to accept invitation.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyMfa = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const resp = await apiRequest<{ message: string; recovery_codes: string[] }>(
        "/auth/staff/mfa/verify",
        {
          method: "POST",
          json: {
            email: email.trim(),
            password,
            totp_code: totpCode.trim(),
          },
        },
      );
      setRecoveryCodes(resp.recovery_codes);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Invalid authenticator code.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout mode="staff">
      <div className="flex flex-col gap-5">
        <div>
          <h1 className="heading-sharp text-2xl sm:text-3xl font-medium text-[#172B4D]">
            {recoveryCodes
              ? "Save Your Recovery Codes"
              : totpUri
                ? "Enroll Authenticator MFA"
                : isReenroll
                  ? "Re-enroll Authenticator MFA"
                  : "Activate Staff Account"}
          </h1>
          <p className="mt-1.5 text-sm text-[#64748B]">
            {recoveryCodes
              ? "These one-time backup codes will only be shown once. Store them securely."
              : totpUri
                ? "Scan this QR code with Google Authenticator, then enter one 6-digit code to finish."
                : isReenroll
                  ? "Redeem your single-use admin reset link to link a new Google Authenticator device."
                  : "Use your single-use staff invitation token to set your password and TOTP authenticator."}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-[#B42318]/30 bg-[#B42318]/5 px-3.5 py-2.5 text-sm text-[#B42318]"
          >
            {error}
          </div>
        )}

        {recoveryCodes ? (
          <div className="flex flex-col gap-4">
            <div className="rounded-xl border border-[#DBEAFE] bg-[#F5F8FF] p-4">
              <div className="grid grid-cols-2 gap-2 font-mono text-xs sm:text-sm font-semibold text-[#172B4D] select-all">
                {recoveryCodes.map((code) => (
                  <div
                    key={code}
                    className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-center"
                  >
                    {code}
                  </div>
                ))}
              </div>
            </div>
            <Button
              type="button"
              variant="primary"
              size="lg"
              onClick={() => navigate("/staff/login")}
            >
              I saved these codes — Go to Staff Sign In
            </Button>
          </div>
        ) : !totpUri ? (
          <form onSubmit={handleAcceptInvite} className="flex flex-col gap-4" noValidate>
            <Input
              label={isReenroll ? "Re-enrolment token" : "Invitation token"}
              autoComplete="off"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder={isReenroll ? "Paste your reset token" : "Paste your invitation token"}
              required
            />
            {!isReenroll && (
              <Input
                label="Full name"
                autoComplete="name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g., Dr. Ananya Verma"
                required
              />
            )}
            <Input
              label="Staff email"
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@institution.edu.in"
              required
            />
            {!isReenroll && (
              <PasswordField
                label="Create staff password (min 12 chars)"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            )}
            <Button type="submit" variant="primary" size="lg" disabled={submitting} className="max-md:min-h-[48px] max-md:w-full">
              {submitting ? "Generating..." : "Generate Authenticator QR"}
            </Button>
          </form>
        ) : (
          <form onSubmit={handleVerifyMfa} className="flex flex-col gap-4" noValidate>
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 flex flex-col items-center gap-3 text-center">
              <div className="rounded-xl bg-white p-3 border border-[#E2E8F0]">
                <QRCodeSVG value={totpUri} size={168} />
              </div>
              <div className="w-full text-xs">
                <p className="font-semibold text-[#172B4D]">Manual setup key</p>
                <p className="mt-1 font-mono text-sm font-semibold tracking-wider text-[#1877F2] break-all select-all">
                  {extractSecret(totpUri)}
                </p>
              </div>
            </div>
            <Input
              label="Staff email"
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            {isReenroll && (
              <PasswordField
                label="Current staff password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            )}
            <Input
              label="6-digit Authenticator Code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="000000"
              className="max-md:text-center max-md:font-mono max-md:tracking-[0.25em]"
              required
            />
            <Button type="submit" variant="primary" size="lg" disabled={submitting} className="max-md:min-h-[48px] max-md:w-full">
              {submitting ? "Verifying..." : "Verify MFA & Generate Recovery Codes"}
            </Button>
          </form>
        )}

        <p className="text-center text-sm text-[#64748B]">
          Already enrolled?{" "}
          <Link to="/staff/login" className="font-semibold text-[#1877F2] hover:underline">
            Staff Sign In
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
}
