import { hubGet } from "./client";

/**
 * Normalize a /api/hub/teams payload into a sorted list of
 * { value, label } options for selects.
 */
export function normalizeTeamOptions(raw) {
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.data)
      ? raw.data
      : Array.isArray(raw?.teams)
        ? raw.teams
        : Array.isArray(raw?.data?.teams)
          ? raw.data.teams
          : [];

  const byValue = new Map();
  list.forEach((item) => {
    if (item == null) return;
    if (typeof item === "string" || typeof item === "number") {
      const name = String(item).trim();
      if (name) {
        byValue.set(name, { value: name, label: name });
      }
      return;
    }

    const value = String(
      item.name ?? item.team ?? item.team_name ?? item.title ?? item.label ?? item.value ?? ""
    ).trim();
    if (!value) return;

    const label = String(
      item.label ?? item.display_name ?? item.displayName ?? value
    ).trim();

    byValue.set(value, { value, label: label || value });
  });

  return [...byValue.values()].sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * GET /api/hub/teams
 * @returns {Promise<Array<{ value: string, label: string }>>}
 */
export async function fetchHubTeams() {
  const response = await hubGet("/teams");
  if (!response || response.error) {
    throw new Error(response?.error || response?.message || "Failed to fetch teams");
  }
  return normalizeTeamOptions(response);
}

/**
 * Normalize a /api/hub/sub-teams payload into a sorted list of
 * { value, label, team, route, departments } options for selects.
 */
export function normalizeSubTeamOptions(raw) {
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.data)
      ? raw.data
      : Array.isArray(raw?.subTeams)
        ? raw.subTeams
        : Array.isArray(raw?.sub_teams)
          ? raw.sub_teams
          : Array.isArray(raw?.data?.subTeams)
            ? raw.data.subTeams
            : Array.isArray(raw?.data?.sub_teams)
              ? raw.data.sub_teams
              : [];

  const byValue = new Map();
  list.forEach((item) => {
    if (item == null) return;
    if (typeof item === "string" || typeof item === "number") {
      const name = String(item).trim();
      if (name) {
        byValue.set(name.toLowerCase(), {
          value: name,
          label: name,
          team: "",
          route: "",
          departments: [],
        });
      }
      return;
    }

    const value = String(
      item.name ??
        item.sub_team ??
        item.subTeam ??
        item.sub_team_name ??
        item.department ??
        item.title ??
        item.label ??
        item.value ??
        ""
    ).trim();
    if (!value) return;

    const label = String(
      item.label ?? item.display_name ?? item.displayName ?? value
    ).trim();
    const team = String(item.team ?? item.team_name ?? item.teamName ?? "").trim();
    const route = String(item.route ?? "").trim();
    const rawDepts = item.departments ?? item.department_names ?? item.permissions;
    const departments = Array.isArray(rawDepts)
      ? rawDepts
          .map((d) => (typeof d === "string" ? d.trim() : String(d?.name ?? d?.department ?? "").trim()))
          .filter(Boolean)
      : [];

    byValue.set(value.toLowerCase(), {
      value,
      label: label || value,
      team,
      route,
      departments,
    });
  });

  return [...byValue.values()].sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * GET /api/hub/sub-teams
 * @returns {Promise<Array<{ value: string, label: string, team: string, route: string, departments: string[] }>>}
 */
export async function fetchHubSubTeams() {
  const response = await hubGet("/sub-teams");
  if (!response || response.error) {
    throw new Error(response?.error || response?.message || "Failed to fetch sub-teams");
  }
  return normalizeSubTeamOptions(response);
}
