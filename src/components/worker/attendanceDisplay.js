import { format, parseISO } from "date-fns";

export const STATUS_TONE = { Present: "success", Absent: "danger", Online: "info" };

export const SOURCE_LABEL = { self: "You", hod: "Your HOD", admin: "Admin" };

/** "2026-12-06" to "Sunday 6 December" */
export const formatSessionDate = (isoDate) => format(parseISO(isoDate), "EEEE d MMMM");

/** "2026-12-06" to "6 Dec" */
export const formatShortDate = (isoDate) => format(parseISO(isoDate), "d MMM");

/** ISO date-time to "9:12 AM" in the viewer's own time zone. */
export const formatTime = (isoDateTime) => format(parseISO(isoDateTime), "h:mm a");
