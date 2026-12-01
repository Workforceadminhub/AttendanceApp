import { z } from "zod";
import { hubDelete, hubGet, hubPost } from "./hub/client";
import { isoDateTime, parse } from "./workerSelf";

/**
 * Sermons (YouTube links) and announcements. Every signed-in user can read
 * them, only a Super Admin can add or remove them.
 * The schemas are the contract (docs/api/worker-self-service-contract.md).
 */

export const CONTENT_ERROR = {
  CONTENT_NOT_ALLOWED: "CONTENT_NOT_ALLOWED", // 403, caller is not a Super Admin
  CONTENT_NOT_FOUND: "CONTENT_NOT_FOUND", // 404
};

const YOUTUBE_URL = /^https:\/\/(www\.|m\.)?(youtube\.com\/(watch\?v=|live\/|shorts\/)|youtu\.be\/)[\w-]{6,}/;

export const sermonSchema = z.object({
  id: z.string(),
  title: z.string(),
  youtubeUrl: z.string(),
  preacher: z.string().nullable(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const announcementSchema = z.object({
  id: z.string(),
  title: z.string(),
  body: z.string(),
  publishedAt: isoDateTime,
});

export const sermonInputSchema = z.object({
  title: z.string().trim().min(1, "Enter a title").max(120, "Keep it under 120 characters"),
  youtubeUrl: z.string().trim().regex(YOUTUBE_URL, "Enter a YouTube link"),
  preacher: z.string().trim().max(80).nullable(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date"),
});

export const announcementInputSchema = z.object({
  title: z.string().trim().min(1, "Enter a title").max(120, "Keep it under 120 characters"),
  body: z.string().trim().min(1, "Enter the announcement").max(2000, "Keep it under 2000 characters"),
});

const sermonList = z.object({ sermons: z.array(sermonSchema) });
const announcementList = z.object({ announcements: z.array(announcementSchema) });

export async function fetchSermons() {
  const res = await hubGet("/sermons");
  return parse(sermonList, res, "GET /sermons").sermons;
}

export async function createSermon(body) {
  const res = await hubPost("/sermons", sermonInputSchema.parse(body));
  return parse(z.object({ sermon: sermonSchema }), res, "POST /sermons").sermon;
}

export async function deleteSermon(id) {
  await hubDelete(`/sermons/${encodeURIComponent(id)}`);
}

export async function fetchAnnouncements() {
  const res = await hubGet("/announcements");
  return parse(announcementList, res, "GET /announcements").announcements;
}

export async function createAnnouncement(body) {
  const res = await hubPost("/announcements", announcementInputSchema.parse(body));
  return parse(z.object({ announcement: announcementSchema }), res, "POST /announcements").announcement;
}

export async function deleteAnnouncement(id) {
  await hubDelete(`/announcements/${encodeURIComponent(id)}`);
}
