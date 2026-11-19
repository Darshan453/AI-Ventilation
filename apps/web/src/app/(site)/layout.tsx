import { HarnessFooter } from "@/components/harness/HarnessFooter";
import { HarnessHeader } from "@/components/harness/HarnessHeader";
import "../landing/landing.css";
import "../landing/sections.css";
import "./site.css";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="l l-site">
      <HarnessHeader />
      <div className="l-main">{children}</div>
      <HarnessFooter />
    </div>
  );
}
