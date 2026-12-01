import { z } from "zod";
import { hubGet, hubPost } from "./hub/client";
import { parse } from "./workerSelf";

/**
 * Workspaces: the roles one account can act in. Every linked account has a
 * Worker workspace, plus up to two leadership roles.
 *
 * A token is scoped to one workspace, exactly as a sign-in is today. Switching
 * returns a fresh sign-in for the chosen workspace, so the rest of the app
 * keeps reading one role from the session.
 *
 * The schemas here are the contract with the backend (mirrored in
 * docs/api/worker-self-service-contract.md).
 */

export const WORKSPACE_ERROR = {
  WORKSPACE_NOT_FOUND: "WORKSPACE_NOT_FOUND", // 404, not one of the caller's workspaces
};

export const permissionLevelSchema = z.enum([
  "WORKER",
  "HOD",
  "ASSISTANT_HOD",
  "SUB_TEAM_ADMIN",
  "TEAM_ADMIN",
  "WORKFORCE_ADMIN",
  "CHURCH_ADMIN",
  "SUPER_ADMIN",
]);

export const workspaceSchema = z.object({
  id: z.string().min(1),
  permissionLevel: permissionLevelSchema,
  /** What the role covers: a department, a team, or null for campus-wide roles. */
  scope: z.string().nullable(),
});

export const workspaceListSchema = z.object({
  activeId: z.string().min(1),
  workspaces: z.array(workspaceSchema).min(1).max(3),
});

/** Same shape as a sign-in response. */
export const workspaceSwitchSchema = z.object({
  accessToken: z.string().min(1),
  permissionLevel: permissionLevelSchema,
  user: z.looseObject({}),
});

const switchRequestSchema = z.object({ workspaceId: z.string().min(1) });

export async function fetchWorkspaces() {
  const res = await hubGet("/session/workspaces");
  return parse(workspaceListSchema, res, "GET /session/workspaces");
}

export async function switchWorkspace(workspaceId) {
  const res = await hubPost("/session/workspace", switchRequestSchema.parse({ workspaceId }));
  return parse(workspaceSwitchSchema, res, "POST /session/workspace");
}
