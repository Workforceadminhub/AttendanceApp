import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../queries/queryKeys";
import {
  fetchActivationInvite,
  fetchCurrentSession,
  fetchMyAttendance,
  markMyAttendance,
} from "../services/workerSelf";

export function useActivationInvite(token) {
  return useQuery({
    queryKey: queryKeys.activationInvite(token),
    queryFn: () => fetchActivationInvite(token),
    enabled: Boolean(token),
    staleTime: Infinity,
  });
}

/** The session a worker can act on now, or null when there is none. */
export function useCurrentSession() {
  return useQuery({
    queryKey: queryKeys.myAttendanceSession(),
    queryFn: fetchCurrentSession,
  });
}

export function useMyAttendance(year) {
  return useQuery({
    queryKey: queryKeys.myAttendance(year),
    queryFn: () => fetchMyAttendance(year),
  });
}

export function useMarkMyAttendance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: markMyAttendance,
    // A retry reuses the same clientRequestId, so never let the library resend.
    retry: false,
    onSuccess: (record) => {
      queryClient.setQueryData(queryKeys.myAttendanceSession(), (session) =>
        session ? { ...session, myRecord: record } : session
      );
      queryClient.invalidateQueries({ queryKey: queryKeys.myAttendance() });
    },
  });
}
