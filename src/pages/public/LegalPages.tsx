import { PageMeta } from "@/components/common/ErrorBoundary";
import { Card, CardContent } from "@/components/ui/card";

function LegalTemplate({
  title,
  canonicalPath,
  sections,
}: {
  title: string;
  canonicalPath: string;
  sections: Array<{ heading: string; body: string }>;
}) {
  return (
    <div className="container max-w-3xl py-12 space-y-6">
      <PageMeta title={title} canonicalPath={canonicalPath} />
      <h1 className="text-3xl font-bold">{title}</h1>
      <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
        <strong>Operator Review Notice:</strong> This legal document draft reflects the technical behavior of NestDoor as implemented and should be reviewed by your legal counsel/operator before public commercial launch.
      </div>
      <div className="space-y-4">
        {sections.map((s) => (
          <Card key={s.heading}>
            <CardContent className="pt-5 space-y-2">
              <h2 className="text-lg font-semibold">{s.heading}</h2>
              <p className="text-sm text-muted-foreground leading-relaxed">{s.body}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function PrivacyPolicyPage() {
  return (
    <LegalTemplate
      title="Privacy Policy"
      canonicalPath="/privacy"
      sections={[
        { heading: "1. Information Collected", body: "Homeowners provide their name, email address, optional contact number, and property details. Visitors provide their mandatory display name, purpose of visit, and optional mobile number or email address." },
        { heading: "2. Camera, Microphone & Media", body: "Camera and microphone permissions are requested explicitly when recording a voice, video, or photo message (or during live calls when enabled). Live calls are never recorded automatically." },
        { heading: "3. Data Retention & Deletion", body: "Recorded voice messages, video messages, and visitor photos are retained for 7 days by default and text history for 90 days by default. Homeowners can delete visitor records or their entire account at any time." },
        { heading: "4. No Third-Party Ad Sharing", body: "NestDoor does not sell visitor or homeowner data or embed invasive third-party advertising trackers." },
      ]}
    />
  );
}

export function TermsPage() {
  return (
    <LegalTemplate
      title="Terms and Conditions"
      canonicalPath="/terms"
      sections={[
        { heading: "1. Service Description", body: "NestDoor provides QR-based visitor communication tools operating on best-effort web technologies and free-tier cloud infrastructure." },
        { heading: "2. Not an Emergency Service", body: "NestDoor is not a life-safety, medical, fire, or emergency dispatch system. Delivery confirmations reflect visitor declarations and homeowner updates rather than independent legal verification." },
        { heading: "3. Account Responsibilities", body: "Property owners are responsible for safeguarding printable QR codes, managing family member permissions, and complying with local privacy laws." },
      ]}
    />
  );
}

export function AcceptableUsePage() {
  return (
    <LegalTemplate
      title="Acceptable Use Policy"
      canonicalPath="/acceptable-use"
      sections={[
        { heading: "1. Prohibited Conduct", body: "Users and visitors must not use NestDoor for harassment, spam, automated flooding, unauthorized surveillance, malware distribution, or impersonating another property." },
        { heading: "2. Enforcement", body: "Property owners may block abusive visitor sessions and disable QR codes. Platform administrators may disable abusive QR codes or suspend accounts upon verified abuse reports." },
      ]}
    />
  );
}

export function CookiePolicyPage() {
  return (
    <LegalTemplate
      title="Cookie & Local Storage Policy"
      canonicalPath="/cookies"
      sections={[
        { heading: "1. Essential Storage Only", body: "NestDoor uses essential browser storage solely for login sessions, language preference, theme mode, unsaved message drafts, and security verification." },
        { heading: "2. Clearing Local Data", body: "Logging out clears cached drafts and private local state automatically." },
      ]}
    />
  );
}

export function AccessibilityPage() {
  return (
    <LegalTemplate
      title="Accessibility Statement"
      canonicalPath="/accessibility"
      sections={[
        { heading: "1. Accessibility Commitments", body: "NestDoor aims to conform to WCAG 2.1 Level AA principles with keyboard navigation, semantic landmarks, screen-reader labels, scalable typography, high-contrast light/dark modes, RTL Arabic layout support, and reduced-motion media queries." },
        { heading: "2. Feedback", body: "If you encounter an accessibility barrier, please reach out through our Contact page." },
      ]}
    />
  );
}
