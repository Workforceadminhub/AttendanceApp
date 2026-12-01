import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../queries/queryKeys";
import {
  fetchActivationInvite,
  fetchCurrentSession,
  fetchMyAttendance,
  markMyAttendance,
} from "../services/workerSelf";
import { fetchMyDepartment, fetchMyProfile, updateMyProfile } from "../services/workerProfile";
import {
  createAnnouncement,
  createSermon,
  deleteAnnouncement,
  deleteSermon,
  fetchAnnouncements,
  fetchSermons,
} from "../services/workerContent";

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

export function useMyProfile() {
  return useQuery({ queryKey: queryKeys.myProfile(), queryFn: fetchMyProfile });
}

export function useUpdateMyProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateMyProfile,
    onSuccess: (profile) => queryClient.setQueryData(queryKeys.myProfile(), profile),
  });
}

export function useMyDepartment() {
  return useQuery({
    queryKey: queryKeys.myDepartment(),
    queryFn: fetchMyDepartment,
    staleTime: 5 * 60 * 1000,
  });
}

export function useSermons() {
  return useQuery({ queryKey: queryKeys.sermons(), queryFn: fetchSermons });
}

export function useAnnouncements() {
  return useQuery({ queryKey: queryKeys.announcements(), queryFn: fetchAnnouncements });
}

/** Add and remove for one kind of content: "sermons" or "announcements". */
export function useContentMutations(kind) {
  const queryClient = useQueryClient();
  const [create, remove] =
    kind === "sermons" ? [createSermon, deleteSermon] : [createAnnouncement, deleteAnnouncement];
  const onSuccess = () => queryClient.invalidateQueries({ queryKey: queryKeys[kind]() });
  return {
    create: useMutation({ mutationFn: create, onSuccess }),
    remove: useMutation({ mutationFn: remove, onSuccess }),
  };
}
