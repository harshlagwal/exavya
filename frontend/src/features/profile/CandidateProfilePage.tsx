import { useQuery } from "@tanstack/react-query";
import { type FormEvent, useEffect, useState } from "react";
import { PortalLayout } from "../../app/layouts/PortalLayout";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { ApiClientError, apiRequest } from "../../lib/api/client";
import { type MeResponse, useMe } from "../../lib/auth/useAuth";

interface InstitutionSearchItem {
  id: string;
  canonical_name: string;
  institution_type: string;
  state_code: string;
  district?: string | null;
}

export function CandidateProfilePage() {
  const { data: me, refetch } = useMe();
  const [fullName, setFullName] = useState("");
  const [programme, setProgramme] = useState("");
  const [instQuery, setInstQuery] = useState("");
  const [selectedInstId, setSelectedInstId] = useState<string | null>(null);
  const [selectedInstName, setSelectedInstName] = useState<string | null>(null);
  const [useOtherInst, setUseOtherInst] = useState(false);
  const [otherInstName, setOtherInstName] = useState("");
  const [otherInstState, setOtherInstState] = useState("");
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [unlistedName, setUnlistedName] = useState("");
  const [unlistedState, setUnlistedState] = useState("");
  const [unlistedMsg, setUnlistedMsg] = useState<string | null>(null);
  const [unlistedError, setUnlistedError] = useState<string | null>(null);

  // Sync form state whenever /me finishes loading or refetches after save/reload
  useEffect(() => {
    if (!me) return;
    setFullName(me.full_name ?? "");
    setProgramme(me.programme ?? "");
    setSelectedInstId(me.institution_id ?? null);
    setSelectedInstName(me.institution_name ?? null);
    setInstQuery(me.institution_name ?? "");
  }, [me]);

  const instSearchQuery = useQuery({
    queryKey: ["inst-search", instQuery],
    queryFn: () =>
      apiRequest<{ items: InstitutionSearchItem[] }>(
        `/institutions/search?q=${encodeURIComponent(instQuery)}&limit=10`,
      ),
    enabled: !useOtherInst && instQuery.trim().length >= 2 && selectedInstId === null,
    retry: false,
  });

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavedMsg(null);
    setErrorMsg(null);

    if (useOtherInst) {
      if (otherInstName.trim().length < 2 || otherInstState.trim().length < 2) {
        setErrorMsg("Please enter both your college name and state code (e.g. PB, DL, MH).");
        return;
      }
    } else {
      const typedUnselected = instQuery.trim().length > 0 && selectedInstId === null;
      if (typedUnselected) {
        setErrorMsg(
          "Please select your institution from the dropdown list, or choose 'Other — Enter my college manually' below.",
        );
        return;
      }
    }

    setSaving(true);
    try {
      const updated = await apiRequest<MeResponse>("/me/profile", {
        method: "PATCH",
        json: {
          full_name: fullName.trim() || undefined,
          programme: programme.trim() || undefined,
          institution_id: useOtherInst ? undefined : (selectedInstId ?? undefined),
          other_institution_name: useOtherInst ? otherInstName.trim() : undefined,
          other_institution_state: useOtherInst ? otherInstState.trim().toUpperCase() : undefined,
        },
      });
      setUseOtherInst(false);
      setOtherInstName("");
      setOtherInstState("");
      setSelectedInstId(updated.institution_id ?? null);
      setSelectedInstName(updated.institution_name ?? null);
      setInstQuery(updated.institution_name ?? "");
      await refetch();
      setSavedMsg("Profile updated.");
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : "Could not save profile. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleUnlistedSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setUnlistedMsg(null);
    setUnlistedError(null);
    try {
      await apiRequest("/institutions/review-requests", {
        method: "POST",
        json: { submitted_name: unlistedName.trim(), state_code: unlistedState.trim() },
      });
      setUnlistedName("");
      setUnlistedState("");
      setUnlistedMsg("Institution verification request submitted.");
    } catch (err) {
      setUnlistedError(
        err instanceof ApiClientError
          ? err.message
          : "Could not submit institution request. Please try again.",
      );
    }
  };

  return (
    <PortalLayout title="Candidate Profile">
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <h2 className="text-lg font-bold text-[#14233B]">Profile &amp; Institution</h2>
          </CardHeader>
          <CardBody>
            <form onSubmit={handleSaveProfile} className="flex flex-col gap-4">
              {errorMsg && (
                <p
                  role="alert"
                  className="rounded-lg border border-[#B42318]/30 bg-[#B42318]/5 px-3 py-2 text-sm text-[#B42318]"
                >
                  {errorMsg}
                </p>
              )}
              {savedMsg && (
                <p
                  role="status"
                  className="rounded-lg border border-[#16794A]/30 bg-[#16794A]/5 px-3 py-2 text-sm text-[#16794A]"
                >
                  {savedMsg}
                </p>
              )}
              <Input
                label="Full name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
              <Input
                label="Programme / Course"
                value={programme}
                onChange={(e) => setProgramme(e.target.value)}
              />
              <div className="flex flex-col gap-2">
                {!useOtherInst ? (
                  <div className="flex flex-col gap-1.5">
                    <Input
                      label="Search institution (AISHE / UGC / AICTE directory)"
                      placeholder="Type at least 2 characters and select from list..."
                      value={instQuery}
                      onChange={(e) => {
                        setInstQuery(e.target.value);
                        setSelectedInstId(null);
                        setSelectedInstName(null);
                        setSavedMsg(null);
                      }}
                    />
                    {selectedInstId && selectedInstName && (
                      <p className="text-xs text-[#16794A]">
                        Saved institution: <strong>{selectedInstName}</strong>
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="grid sm:grid-cols-3 gap-3 rounded-xl border border-[#DBEAFE] bg-[#F5F8FF] p-3">
                    <div className="sm:col-span-2">
                      <Input
                        label="College / Institution name"
                        placeholder="Enter your college name"
                        value={otherInstName}
                        onChange={(e) => setOtherInstName(e.target.value)}
                        required
                      />
                    </div>
                    <Input
                      label="State code"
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
                      setSelectedInstId(null);
                      setSelectedInstName(null);
                      setInstQuery("");
                      setErrorMsg(null);
                    }}
                    className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
                  >
                    {useOtherInst
                      ? "Search official AISHE list instead"
                      : "Other — Enter my college manually"}
                  </button>
                </div>
              </div>
              {instSearchQuery.data && instSearchQuery.data.items.length > 0 && (
                <ul className="border border-[#E2E7EF] rounded-lg divide-y divide-[#E2E7EF] max-h-40 overflow-y-auto">
                  {instSearchQuery.data.items.map((inst) => (
                    <li key={inst.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedInstId(inst.id);
                          setSelectedInstName(inst.canonical_name);
                          setInstQuery(inst.canonical_name);
                          setErrorMsg(null);
                        }}
                        className="w-full text-left px-3 py-2 text-sm hover:bg-[#F5F7FA] cursor-pointer"
                      >
                        {inst.canonical_name} ({inst.state_code})
                        {inst.district ? ` · ${inst.district}` : ""}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <Button type="submit" variant="primary" disabled={saving}>
                {saving ? "Saving..." : "Save Profile"}
              </Button>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-lg font-bold text-[#14233B]">Institution Not Listed?</h2>
          </CardHeader>
          <CardBody>
            <form onSubmit={handleUnlistedSubmit} className="flex flex-col gap-4">
              {unlistedError && (
                <p role="alert" className="text-sm text-[#B42318]">
                  {unlistedError}
                </p>
              )}
              {unlistedMsg && (
                <p role="status" className="text-sm text-[#16794A]">
                  {unlistedMsg}
                </p>
              )}
              <Input
                label="Institution name"
                required
                value={unlistedName}
                onChange={(e) => setUnlistedName(e.target.value)}
              />
              <Input
                label="State / UT code (e.g. DL, KA, MH)"
                required
                maxLength={16}
                value={unlistedState}
                onChange={(e) => setUnlistedState(e.target.value)}
              />
              <Button type="submit" variant="secondary">
                Request Institution Verification
              </Button>
            </form>
          </CardBody>
        </Card>
      </div>
    </PortalLayout>
  );
}
