import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { queryKeys } from "../queries/queryKeys";
import { fetchWorkspaces, switchWorkspace } from "../services/workspaces";
import { isNetworkError } from "../services/workerSelf";
import { getAccessToken, persistSession } from "../utils/authSession";
import { ensureSessionRoute, getPostLoginPath, resolveAdminRoute } from "../utils/routeObject";

const LEVEL_LABEL = {
  WORKER: "Worker",
  HOD: "HOD",
  ASSISTANT_HOD: "Assistant HOD",
  SUB_TEAM_ADMIN: "Sub-team Admin",
  TEAM_ADMIN: "Team Admin",
  WORKFORCE_ADMIN: "Team Admin",
  CHURCH_ADMIN: "Church Admin",
  SUPER_ADMIN: "Super Admin",
};

export const workspaceLabel = ({ permissionLevel, scope }) =>
  [LEVEL_LABEL[permissionLevel] ?? permissionLevel, scope].filter(Boolean).join(", ");

/**
 * The other workspaces this account can switch to, and the switch itself.
 * `others` is empty for an account with one workspace, or while the list is
 * unavailable, so callers render nothing extra in that case.
 */
export function useWorkspaces() {
  const token = getAccessToken();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data } = useQuery({
    queryKey: queryKeys.workspaces(token),
    queryFn: fetchWorkspaces,
    enabled: Boolean(token),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const mutation = useMutation({
    mutationFn: switchWorkspace,
    onSuccess: ({ accessToken, user, permissionLevel }) => {
      const authUser = persistSession(accessToken, user, { permissionLevel });
      if (permissionLevel !== "WORKER" && !authUser.route?.trim()) {
        const derived = resolveAdminRoute(authUser);
        if (derived) authUser.route = derived;
      }
      if (permissionLevel !== "WORKER") ensureSessionRoute(authUser);
      sessionStorage.setItem("authUser", JSON.stringify(authUser));
      // Nothing cached for the previous role may show under the new one.
      queryClient.clear();
      navigate(getPostLoginPath(authUser), { replace: true });
    },
    onError: (error) => {
      toast.error(
        isNetworkError(error)
          ? "No connection. Check your internet and try again."
          : "Could not switch. Try again."
      );
    },
  });

  const others = (data?.workspaces ?? [])
    .filter((workspace) => workspace.id !== data.activeId)
    .map((workspace) => ({ id: workspace.id, label: workspaceLabel(workspace) }));

  return { others, switchTo: mutation.mutate, isSwitching: mutation.isPending };
}
