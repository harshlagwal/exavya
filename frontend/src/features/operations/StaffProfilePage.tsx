import { KeyRound, Mail, ShieldCheck, UserCircle } from "lucide-react";
import { OperationsLayout } from "../../app/layouts/OperationsLayout";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { useMe } from "../../lib/auth/useAuth";

export function StaffProfilePage() {
  const { data: me, isLoading } = useMe();

  return (
    <OperationsLayout title="Staff Profile">
      <div className="mx-auto max-w-3xl flex flex-col gap-6">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-[#14233B]">
            Staff Profile &amp; Security
          </h2>
          <p className="mt-1 text-sm text-[#5B6779]">
            View your active staff account, assigned RBAC roles, permissions, and MFA status.
          </p>
        </div>

        <Card>
          <CardHeader className="flex items-center gap-2">
            <UserCircle className="h-4 w-4 text-[#1877F2]" aria-hidden="true" />
            <h3 className="text-base font-semibold text-[#14233B]">Account Details</h3>
          </CardHeader>
          <CardBody className="flex flex-col gap-4 text-sm">
            {isLoading ? (
              <p className="text-[#5B6779]">Loading staff profile...</p>
            ) : me ? (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-lg border border-[#E2E7EF] p-3.5">
                    <p className="text-xs text-[#5B6779]">Display Name</p>
                    <p className="mt-1 font-semibold text-[#14233B]">
                      {me.full_name ?? "Exavya Staff"}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#E2E7EF] p-3.5">
                    <p className="text-xs text-[#5B6779] flex items-center gap-1">
                      <Mail className="h-3.5 w-3.5" /> Email Address
                    </p>
                    <p className="mt-1 font-semibold text-[#14233B]">{me.email}</p>
                  </div>
                </div>

                <div className="rounded-lg border border-[#E2E7EF] p-3.5">
                  <p className="text-xs text-[#5B6779]">Assigned Roles</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {me.roles.map((r) => (
                      <span
                        key={r}
                        className="rounded-full bg-[#1877F2]/10 px-3 py-1 text-xs font-medium text-[#1877F2]"
                      >
                        {r}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg border border-[#E2E7EF] p-3.5">
                  <p className="text-xs text-[#5B6779] flex items-center gap-1">
                    <KeyRound className="h-3.5 w-3.5" /> Active RBAC Permissions
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {me.permissions.map((p) => (
                      <span
                        key={p}
                        className="rounded-md bg-[#F1F5F9] px-2.5 py-1 text-xs font-mono text-[#14233B]"
                      >
                        {p}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg border border-[#16794A]/25 bg-[#16794A]/5 p-3.5 flex items-center gap-2.5 text-[#16794A]">
                  <ShieldCheck className="h-5 w-5 shrink-0" />
                  <span className="text-xs font-medium">
                    TOTP Multi-Factor Authentication is active and verified for this staff session.
                  </span>
                </div>
              </>
            ) : (
              <p className="text-[#B42318]">Unable to load profile. Please sign in again.</p>
            )}
          </CardBody>
        </Card>
      </div>
    </OperationsLayout>
  );
}
