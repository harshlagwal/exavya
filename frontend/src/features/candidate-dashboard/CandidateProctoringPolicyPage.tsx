import { ShieldCheck } from "lucide-react";
import { PortalLayout } from "../../app/layouts/PortalLayout";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";

export function CandidateProctoringPolicyPage() {
  return (
    <PortalLayout title="Proctoring Policy">
      <div className="flex flex-col gap-6 max-w-4xl">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-[#14233B]">
            Exam Monitoring &amp; SEB Policy
          </h2>
          <p className="mt-1 text-sm text-[#5B6779]">
            Clear disclosure of browser signals, Safe Exam Browser mode, phone QR companion, and human review.
          </p>
        </div>

        <Card>
          <CardHeader className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-[#1877F2]" />
            <h3 className="text-base font-semibold text-[#14233B]">
              Proctoring &amp; Integrity Standards
            </h3>
          </CardHeader>
          <CardBody className="space-y-4 text-sm text-[#172033] leading-relaxed">
            <p>
              <strong>Browser-Only vs Safe Exam Browser (SEB):</strong> A standard web browser can
              report tab-switch, focus, and fullscreen events, but cannot lock down your operating
              system. Where stronger lockdown is required, assessments may require Safe Exam Browser
              as a separate installed application.
            </p>
            <p>
              <strong>Camera, Microphone &amp; Phone QR Companion:</strong> Before the server timer
              starts, you verify camera and microphone readiness—either on your laptop or by pairing
              your phone via the secure Wi-Fi QR companion. Companion streams disconnect automatically
              when you submit your exam.
            </p>
            <p>
              <strong>Automated Warnings &amp; Human Review:</strong> Phone detections and prolonged
              gaze-away events are logged with your attempt and surfaced to human proctors.
              Probabilistic AI detections are never treated as automatic proof of misconduct without
              human review, and you can submit a formal appeal anytime from{" "}
              <strong>Appeals &amp; Reviews</strong>.
            </p>
          </CardBody>
        </Card>
      </div>
    </PortalLayout>
  );
}
