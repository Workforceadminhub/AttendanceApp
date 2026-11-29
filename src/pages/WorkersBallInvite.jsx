import { useEffect } from "react";
import { LockClosedIcon } from "@heroicons/react/24/outline";
import { applyPageMeta, resolvePageMeta } from "../utils/pageMeta";

export default function WorkersBallInvite() {
  // Drop any invite token query parameter from the address bar and history.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("token")) return;
    url.searchParams.delete("token");
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`
    );
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const title = "Registration Closed · Workers Ball 2026";
    const baseMeta = resolvePageMeta("/workers-ball/invite");
    applyPageMeta({ ...baseMeta, title, ogTitle: title }, "/workers-ball/invite");
  }, []);

  return (
    <div className="min-h-screen bg-cream flex flex-col relative overflow-x-hidden">
      {/* Subtle Ambient Architectural Watermark */}
      <div
        className="pointer-events-none fixed -top-32 -right-32 opacity-35"
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 360 360"
          fill="none"
          className="w-96 h-96 text-ink-200 wb26-orbit-slow"
        >
          <circle
            cx="180"
            cy="180"
            r="160"
            stroke="currentColor"
            strokeWidth="1"
            strokeDasharray="6 8"
          />
          <circle cx="180" cy="180" r="120" stroke="currentColor" strokeWidth="1" />
        </svg>
      </div>

      {/* Header */}
      <header className="border-b border-ink-200 bg-cream relative z-20">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/logo.jpg"
              alt="Harvesters"
              className="h-12 w-auto select-none mix-blend-multiply shrink-0"
            />
            <span className="hidden sm:inline-block h-4 w-px bg-ink-200" />
            <div className="min-w-0">
              <span className="block text-xs font-mono uppercase tracking-tag text-ink-900 font-semibold truncate">
                Workers Ball ’26
              </span>
              <span className="hidden sm:block text-2xs font-mono text-ink-500">
                Harvesters Gbagada Campus
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-sienna/10 border border-sienna/20 px-3 py-1 text-2xs font-mono uppercase tracking-tag text-sienna font-semibold">
              <LockClosedIcon className="h-3.5 w-3.5" />
              Registration Closed
            </span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 px-5 py-8 sm:px-8 sm:py-12 relative z-10">
        <div className="max-w-xl mx-auto space-y-6">
          {/* Hero Eyebrow & Title */}
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 text-2xs font-mono uppercase tracking-tag text-sienna font-semibold mb-1.5">
                <span className="qc-live-dot" />
                <span>Workers Ball 2026 &middot; Harvesters Gbagada</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-semibold text-ink-900 tracking-tight leading-snug">
                Registration Closed
              </h1>
            </div>
            <div className="hidden sm:flex flex-col items-end text-right shrink-0">
              <span className="text-2xs font-mono uppercase tracking-tag text-ink-400">
                EDITION
              </span>
              <span className="font-mono qc-num text-lg font-semibold text-ink-900">
                2026
              </span>
            </div>
          </div>

          {/* Official 2026 Gala Event Banner */}
          <aside
            aria-label="Event Details"
            className="wb26-panel overflow-hidden rounded-2xl border border-ink-800 bg-[#0A0E1A] text-cream shadow-xl"
          >
            <div className="flex flex-col sm:flex-row items-center sm:items-stretch">
              <div className="w-full sm:w-44 md:w-48 shrink-0 bg-black/40 flex items-center justify-center p-3 border-b sm:border-b-0 sm:border-r border-ink-800">
                <img
                  src="/wb26/official-flyer.jpg"
                  alt="Harvesters Gbagada Workers Ball 2026: All Stars Jersey and Jazz"
                  className="w-full h-auto max-h-56 sm:max-h-none object-cover rounded-lg shadow-md select-none"
                />
              </div>
              <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between space-y-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-2xs font-mono uppercase tracking-widest text-[#F6B042] font-semibold mb-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#F6B042] animate-pulse" />
                    <span>Harvesters Gbagada Gala</span>
                  </div>
                  <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                    All Stars Workers Ball
                  </h2>
                  <p className="text-sm font-semibold text-[#F6B042] mt-0.5">
                    Theme: Jersey &amp; Jazz
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-ink-800/80 text-xs">
                  <div>
                    <span className="block text-2xs font-mono uppercase tracking-wider text-ink-400">
                      Date &amp; Time
                    </span>
                    <span className="font-semibold text-cream">
                      Sun 29th Nov &middot; 3PM
                    </span>
                  </div>
                  <div>
                    <span className="block text-2xs font-mono uppercase tracking-wider text-ink-400">
                      Dress Code
                    </span>
                    <span className="font-semibold text-[#F6B042]">Jersey</span>
                  </div>
                  <div className="col-span-2">
                    <span className="block text-2xs font-mono uppercase tracking-wider text-ink-400">
                      Venue
                    </span>
                    <span className="font-medium text-ink-200">
                      Main Auditorium, Harvesters Gbagada
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </aside>

          {/* Closed Notice */}
          <section className="wb26-panel qc-card p-6 sm:p-8 text-center space-y-4">
            <div className="mx-auto w-12 h-12 rounded-full bg-sienna/10 border border-sienna/20 flex items-center justify-center text-sienna">
              <LockClosedIcon className="h-6 w-6" />
            </div>
            <div className="space-y-2">
              <span className="qc-eyebrow">
                Registration Closed &middot; Workers Ball 2026
              </span>
              <h2 className="text-xl font-semibold text-ink-900">
                Workers Ball 2026 Registration is Closed
              </h2>
              <p className="text-sm text-ink-600 max-w-md mx-auto leading-relaxed">
                Registration and invitation confirmations for the Harvesters
                Gbagada All Stars Workers Ball 2026 have officially closed.
              </p>
            </div>
            <div className="rounded-xl border border-ink-200 bg-cream p-4 text-xs text-ink-600 max-w-md mx-auto leading-relaxed">
              Already confirmed your attendance? Check your email inbox for your
              official <strong className="text-ink-900 font-mono">HGWB</strong>{" "}
              Gala Pass and QR code to present at the accreditation desk.
            </div>
          </section>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-ink-200 py-5 px-5 sm:px-8 text-center text-xs text-ink-500 relative z-10 bg-cream">
        <div className="max-w-5xl mx-auto flex items-center justify-center">
          <span>
            Harvesters International Christian Centre, Gbagada Campus &middot;
            Workers Ball 2026
          </span>
        </div>
      </footer>
    </div>
  );
}
