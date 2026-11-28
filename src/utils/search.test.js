import { describe, expect, it, vi } from "vitest";
import {
  normalizePhoneForSearch,
  normalizeSearchQuery,
  toTitleCase,
  getCaseVariants,
  matchesSearchQuery,
  executeSmartSearch,
  executeSmartPaginatedSearch,
} from "./search";

describe("search normalization", () => {
  it("normalizes local, international, and formatted phone numbers", () => {
    expect(normalizePhoneForSearch("08012345678")).toBe("8012345678");
    expect(normalizePhoneForSearch("8012345678")).toBe("8012345678");
    expect(normalizePhoneForSearch("+2348012345678")).toBe("8012345678");
    expect(normalizePhoneForSearch("234 801-234-5678")).toBe("8012345678");
    expect(normalizePhoneForSearch("Ayodeji")).toBeNull();
  });

  it("collapses whitespace and normalizes phone queries", () => {
    expect(normalizeSearchQuery("  Ayodeji   Paul  Eluwande  ")).toBe("Ayodeji Paul Eluwande");
    expect(normalizeSearchQuery(" 0801-234-5678 ")).toBe("8012345678");
    expect(normalizeSearchQuery("   ")).toBe("");
  });

  it("produces Title Case and deduplicated case variants", () => {
    expect(toTitleCase("ayodeji o'connor ade-ola")).toBe("Ayodeji O'Connor Ade-Ola");
    expect(getCaseVariants("ayodeji")).toEqual(["ayodeji", "Ayodeji", "AYODEJI"]);
    expect(getCaseVariants("Ayodeji")).toEqual(["Ayodeji", "ayodeji", "AYODEJI"]);
    expect(getCaseVariants("ada@example.com")).toEqual(["ada@example.com"]);
    expect(getCaseVariants("8012345678")).toEqual(["8012345678"]);
  });
});

describe("matchesSearchQuery", () => {
  const worker = {
    id: 42,
    firstname: "Grace",
    othername: "Chizoba",
    lastname: "Nwannukwu",
    fullname: "Grace Chizoba Nwannukwu",
    phonenumber: "8012345678",
    email: "grace.nwannukwu@example.com",
    department: "Choir",
    team: "Programs",
  };

  it("matches case-insensitively across first, middle, and last names in any order", () => {
    expect(matchesSearchQuery(worker, "grace")).toBe(true);
    expect(matchesSearchQuery(worker, "GRACE")).toBe(true);
    expect(matchesSearchQuery(worker, "gRaCe cHiZoBa nWaNnUkWu")).toBe(true);
    expect(matchesSearchQuery(worker, "grace nwannukwu")).toBe(true);
    expect(matchesSearchQuery(worker, "nwannukwu grace")).toBe(true);
    expect(matchesSearchQuery(worker, "chizoba nwannukwu")).toBe(true);
    expect(matchesSearchQuery(worker, "grace chizoba")).toBe(true);
    expect(matchesSearchQuery(worker, "grace smith")).toBe(false);
  });

  it("matches formatted and prefixed phone numbers", () => {
    expect(matchesSearchQuery(worker, "08012345678")).toBe(true);
    expect(matchesSearchQuery(worker, "+2348012345678")).toBe(true);
    expect(matchesSearchQuery(worker, "801234")).toBe(true);
    expect(matchesSearchQuery(worker, "08099999999")).toBe(false);
  });
});

describe("executeSmartSearch", () => {
  it("makes a single request when the primary query hits", async () => {
    const fetchByTerm = vi.fn().mockResolvedValue([{ id: 1, fullname: "Ada Okeke" }]);
    const rows = await executeSmartSearch({ query: "Ada", fetchByTerm });
    expect(rows).toEqual([{ id: 1, fullname: "Ada Okeke" }]);
    expect(fetchByTerm).toHaveBeenCalledTimes(1);
    expect(fetchByTerm).toHaveBeenCalledWith("Ada");
  });

  it("falls back to Title Case when a case-sensitive backend misses lowercase input", async () => {
    const fetchByTerm = vi.fn(async (term) =>
      term === "Ayodeji" ? [{ id: 1, firstname: "Ayodeji", lastname: "Eluwande" }] : []
    );
    const rows = await executeSmartSearch({ query: "ayodeji", fetchByTerm });
    expect(rows).toHaveLength(1);
    expect(fetchByTerm.mock.calls.map((c) => c[0])).toEqual(["ayodeji", "Ayodeji"]);
  });

  it("handles first + middle + last name when backend only matches single name columns", async () => {
    const db = [
      { id: 1, firstname: "Ayodeji", othername: "Mark", lastname: "Smith" },
      { id: 2, firstname: "Ayodeji", othername: "Paul", lastname: "Eluwande" },
    ];
    const fetchByTerm = vi.fn(async (term) =>
      db.filter((w) => w.firstname.includes(term) || w.lastname.includes(term))
    );

    const rows = await executeSmartSearch({
      query: "ayodeji paul eluwande",
      fetchByTerm,
    });
    expect(rows.map((r) => r.id)).toEqual([2]);
  });

  it("falls back to last token when first token is a middle name not indexed by backend", async () => {
    const db = [
      { id: 2, firstname: "Ayodeji", othername: "Paul", lastname: "Eluwande" },
    ];
    const fetchByTerm = vi.fn(async (term) =>
      db.filter((w) => w.firstname.includes(term) || w.lastname.includes(term))
    );

    const rows = await executeSmartSearch({
      query: "paul eluwande",
      fetchByTerm,
    });
    expect(rows.map((r) => r.id)).toEqual([2]);
  });
});

describe("executeSmartPaginatedSearch", () => {
  it("falls back to anchor token collection and paginates filtered multi-word matches", async () => {
    const db = [
      { id: 1, firstname: "Grace", othername: "Chizoba", lastname: "Nwannukwu" },
      { id: 2, firstname: "Grace", othername: "Ada", lastname: "Okafor" },
      { id: 3, firstname: "Grace", othername: "Chizoba", lastname: "Nwankwo" },
    ];
    const fetchPageByTerm = vi.fn(async (term, { page, limit }) => {
      const hits = db.filter((w) => w.firstname === term || w.lastname === term);
      return {
        data: hits.slice((page - 1) * limit, page * limit),
        pagination: { page, limit, total: hits.length, totalPages: Math.max(1, Math.ceil(hits.length / limit)), hasNext: false, hasPrev: false },
      };
    });
    const fetchAllByTerm = vi.fn(async (term) =>
      db.filter((w) => w.firstname === term || w.lastname === term)
    );

    const result = await executeSmartPaginatedSearch({
      query: "grace chizoba",
      page: 1,
      limit: 1,
      fetchPageByTerm,
      fetchAllByTerm,
    });

    expect(result.data.map((r) => r.id)).toEqual([1]);
    expect(result.pagination).toEqual({
      page: 1,
      limit: 1,
      total: 2,
      totalPages: 2,
      hasNext: true,
      hasPrev: false,
    });
  });
});
