import { createElement } from "react";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { act, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import {
  APP_NAME,
  applyPageMeta,
  renderMetaIntoHtml,
  resolvePageMeta,
} from "./pageMeta";
import PageMeta from "../components/PageMeta";
import { setDynamicDepartments } from "./routeObject";

describe("pageMeta", () => {
  beforeEach(() => {
    document.head.innerHTML = "";
    document.title = "";
    setDynamicDepartments(null);
  });

  afterEach(() => {
    setDynamicDepartments(null);
  });

  it("resolves root path to Workers Hub - Harvesters Gbagada", () => {
    const meta = resolvePageMeta("/");
    expect(meta.title).toBe(APP_NAME);
    expect(meta.ogImage).toBe("/logo512.png");
  });

  it("resolves Workers Ball 2026 registration and scanner routes with WB26 OG data", () => {
    const wbMeta = resolvePageMeta("/wb26");
    expect(wbMeta.title).toBe("Workers Ball 2026 · Harvesters Gbagada");
    expect(wbMeta.ogImage).toBe("/wb26-og.jpg");
    expect(wbMeta.themeColor).toBe("#0A0E1A");

    const scanMeta = resolvePageMeta("/scan/wb26");
    expect(scanMeta.title).toBe("Accreditation Scanner · Workers Ball 2026");
    expect(scanMeta.ogImage).toBe("/wb26-og.jpg");
  });

  it("resolves awakening subdomain and /awakening route", () => {
    const subMeta = resolvePageMeta("/", "awakening.hiccgbagada.com");
    expect(subMeta.title).toBe("Awakening Conference Registration · Harvesters Gbagada");
    expect(resolvePageMeta("/awakening").title).toBe(
      "Awakening Conference Registration · Harvesters Gbagada"
    );
  });

  it("resolves dynamic department and hub routes", () => {
    expect(resolvePageMeta("/department/choir/workers").title).toBe(
      `Choir Workers · ${APP_NAME}`
    );
    expect(resolvePageMeta("/attendance/admin/ministry").title).toBe(
      `Ministry Attendance · ${APP_NAME}`
    );
    expect(resolvePageMeta("/hub/trainings/123").title).toBe(
      `Training Details · ${APP_NAME}`
    );
    expect(resolvePageMeta("/verify/CERT-001").title).toBe(
      `Verify Certificate (CERT-001) · ${APP_NAME}`
    );
    const resolver = (slug) =>
      ({
        ld: "Leadership Development",
        wadata: "Workforce Admin",
        diamont: "Diamond ET",
      })[slug] || "";
    expect(resolvePageMeta("/dashboard/ld", "", resolver).title).toBe(
      `Leadership Development Dashboard · ${APP_NAME}`
    );
    expect(resolvePageMeta("/attendance/diamont", "", resolver).title).toBe(
      `Diamond ET Attendance · ${APP_NAME}`
    );
    expect(resolvePageMeta("/dashboard/wadata", "", resolver).title).toBe(
      `Workforce Admin Dashboard · ${APP_NAME}`
    );
  });

  it("updates document.title reactively once /api/departments populates the catalog", () => {
    render(
      createElement(
        MemoryRouter,
        { initialEntries: ["/attendance/diamont"] },
        createElement(PageMeta)
      )
    );
    expect(document.title).toBe(`Diamont Attendance · ${APP_NAME}`);

    act(() => {
      setDynamicDepartments([
        { id: 68, name: "Diamond ET", team: "Programs", route: "/diamont", isactive: true },
        { id: 132, name: "Workforce Admin", team: "Ministry", route: "/wadata", isactive: true },
      ]);
    });

    expect(document.title).toBe(`Diamond ET Attendance · ${APP_NAME}`);
  });

  it("applies title, description, OG, and Twitter meta tags to document.head", () => {
    const meta = resolvePageMeta("/wb26");
    applyPageMeta(meta, "/wb26");

    expect(document.title).toBe("Workers Ball 2026 · Harvesters Gbagada");
    expect(
      document.head.querySelector('meta[name="description"]')?.getAttribute("content")
    ).toContain("Workers Ball 2026");
    expect(
      document.head.querySelector('meta[property="og:title"]')?.getAttribute("content")
    ).toBe("Workers Ball 2026 · Harvesters Gbagada");
    expect(
      document.head.querySelector('meta[property="og:image"]')?.getAttribute("content")
    ).toBe("https://attendance.hiccgbagada.com/wb26-og.jpg");
    expect(
      document.head.querySelector('meta[name="twitter:image"]')?.getAttribute("content")
    ).toBe("https://attendance.hiccgbagada.com/wb26-og.jpg");
  });

  it("renders route metadata into an HTML template string for static builds", () => {
    const template = `<!doctype html><html><head>
      <meta name="theme-color" content="#000000" />
      <title>Workers Hub - Harvesters Gbagada</title>
      <meta name="description" content="Default" />
      <meta property="og:title" content="Workers Hub - Harvesters Gbagada" />
      <meta property="og:description" content="Default OG" />
      <meta property="og:image" content="/logo.jpg" />
      <meta property="og:image:alt" content="Workers Hub - Harvesters Gbagada" />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content="Workers Hub - Harvesters Gbagada" />
      <meta name="twitter:description" content="Default Twitter" />
      <meta name="twitter:image" content="/logo.jpg" />
    </head><body></body></html>`;

    const wbHtml = renderMetaIntoHtml(template, "/wb26");
    expect(wbHtml).toContain("<title>Workers Ball 2026 · Harvesters Gbagada</title>");
    expect(wbHtml).toContain('<meta property="og:image" content="https://attendance.hiccgbagada.com/wb26-og.jpg" />');
    expect(wbHtml).toContain('<meta name="theme-color" content="#0A0E1A" />');
  });
});
