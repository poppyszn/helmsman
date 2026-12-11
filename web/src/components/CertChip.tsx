import type { Cert } from "@/lib/api";

const tone: Record<Cert["state"], string> = {
  ok: "bg-healthy",
  warn: "bg-degraded",
  soon: "bg-down",
  expired: "bg-down",
  problem: "bg-down",
};

/** What a certificate countdown says in a few words. */
export function certText(c: Cert): string {
  if (c.state === "expired") return "Certificate expired";
  if (c.state === "problem") return c.problem ? `Certificate: ${c.problem}` : "Certificate problem";
  return `Certificate expires in ${c.days_left} day${c.days_left === 1 ? "" : "s"}`;
}

/** A dot and a sentence: the certificate countdown under an app address. */
export function CertChip({ cert }: { cert: Cert }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
      <span aria-hidden className={`size-1.5 rounded-full ${tone[cert.state]}`} />
      <span className={cert.state === "ok" ? "" : cert.state === "warn" ? "text-degraded" : "text-down"}>{certText(cert)}</span>
    </span>
  );
}
