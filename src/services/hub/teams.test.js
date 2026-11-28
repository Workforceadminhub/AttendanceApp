import { describe, expect, it } from "vitest";
import { normalizeSubTeamOptions, normalizeTeamOptions } from "./teams";

describe("normalizeTeamOptions", () => {
  it("keeps Gbagada Campus when returned by the teams API", () => {
    expect(
      normalizeTeamOptions([
        "Districts",
        { name: "Gbagada Campus", display_name: "Gbagada Campus" },
      ])
    ).toEqual([
      { value: "Districts", label: "Districts" },
      { value: "Gbagada Campus", label: "Gbagada Campus" },
    ]);
  });
});

describe("normalizeSubTeamOptions", () => {
  it("normalizes string and object sub-team payloads from /api/hub/sub-teams", () => {
    expect(
      normalizeSubTeamOptions({
        data: [
          {
            name: "Workforce Growth",
            team: "Ministry",
            route: "/wfg",
            departments: ["Call Centre", "Pastoral Care"],
          },
          "Leadership Development",
        ],
      })
    ).toEqual([
      {
        value: "Leadership Development",
        label: "Leadership Development",
        team: "",
        route: "",
        departments: [],
      },
      {
        value: "Workforce Growth",
        label: "Workforce Growth",
        team: "Ministry",
        route: "/wfg",
        departments: ["Call Centre", "Pastoral Care"],
      },
    ]);
  });
});
