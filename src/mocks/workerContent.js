import { getMockState, getScenario, setMockState } from "./scenarios";
import { fail, mockSessionUser } from "./workerSelfService";

/**
 * Mock routes for sermons and announcements
 * (docs/api/worker-self-service-contract.md). Newest first.
 */

const DAY = 24 * 60 * 60 * 1000;
const pad = (n) => String(n).padStart(2, "0");
/** The Sunday `weeksAgo` weeks before the most recent one, as a local calendar date. */
function sunday(weeksAgo, now) {
  const d = new Date(now);
  d.setDate(d.getDate() - d.getDay() - 7 * weeksAgo);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function seed(now = Date.now()) {
  return {
    sermons: [
      { id: "ser_3", title: "Built to last", youtubeUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", preacher: "Pastor Bolaji Idowu", date: sunday(0, now) },
      { id: "ser_2", title: "The work of the ministry", youtubeUrl: "https://youtu.be/9bZkp7q19f0", preacher: null, date: sunday(1, now) },
      { id: "ser_1", title: "Faithful in little", youtubeUrl: "https://www.youtube.com/watch?v=kJQP7kiw5Fk", preacher: "Pastor Bolaji Idowu", date: sunday(2, now) },
    ],
    announcements: [
      { id: "ann_2", title: "Workers meeting this Saturday", body: "All workers meet in the main auditorium at 9:00 AM. Come with your department.", publishedAt: new Date(now - 1 * DAY).toISOString() },
      { id: "ann_1", title: "New attendance marking", body: "From this Sunday you can mark your own attendance from your phone once you are at church.", publishedAt: new Date(now - 6 * DAY).toISOString() },
    ],
  };
}

function load() {
  const saved = getMockState("content");
  if (saved) return saved;
  return getScenario().content === "empty" ? { sermons: [], announcements: [] } : seed();
}

function assertLoads() {
  if (getScenario().content === "error") throw fail(500, undefined, "Something went wrong. Please try again.");
}

function assertSuperAdmin() {
  const user = mockSessionUser();
  if (user?.permissionLevel !== "SUPER_ADMIN") {
    throw fail(403, "CONTENT_NOT_ALLOWED", "Only a Super Admin can do this.");
  }
}

const newId = (prefix) => `${prefix}_${Date.now().toString(36)}`;

function remove(kind, id) {
  const content = load();
  if (!content[kind].some((item) => item.id === id)) {
    throw fail(404, "CONTENT_NOT_FOUND", "That item no longer exists.");
  }
  setMockState("content", { ...content, [kind]: content[kind].filter((item) => item.id !== id) });
  return { success: true };
}

export const workerContentRoutes = [
  {
    method: "GET",
    pattern: /^\/api\/hub\/sermons$/,
    handler: () => {
      assertLoads();
      return { success: true, data: { sermons: load().sermons } };
    },
  },
  {
    method: "POST",
    pattern: /^\/api\/hub\/sermons$/,
    handler: ({ data }) => {
      assertSuperAdmin();
      const content = load();
      const sermon = { id: newId("ser"), title: data.title, youtubeUrl: data.youtubeUrl, preacher: data.preacher ?? null, date: data.date };
      const sermons = [sermon, ...content.sermons].sort((a, b) => b.date.localeCompare(a.date));
      setMockState("content", { ...content, sermons });
      return { success: true, data: { sermon } };
    },
  },
  {
    method: "DELETE",
    pattern: /^\/api\/hub\/sermons\/([^/]+)$/,
    handler: ({ match }) => {
      assertSuperAdmin();
      return remove("sermons", decodeURIComponent(match[1]));
    },
  },
  {
    method: "GET",
    pattern: /^\/api\/hub\/announcements$/,
    handler: () => {
      assertLoads();
      return { success: true, data: { announcements: load().announcements } };
    },
  },
  {
    method: "POST",
    pattern: /^\/api\/hub\/announcements$/,
    handler: ({ data }) => {
      assertSuperAdmin();
      const content = load();
      const announcement = { id: newId("ann"), title: data.title, body: data.body, publishedAt: new Date().toISOString() };
      setMockState("content", { ...content, announcements: [announcement, ...content.announcements] });
      return { success: true, data: { announcement } };
    },
  },
  {
    method: "DELETE",
    pattern: /^\/api\/hub\/announcements\/([^/]+)$/,
    handler: ({ match }) => {
      assertSuperAdmin();
      return remove("announcements", decodeURIComponent(match[1]));
    },
  },
];
