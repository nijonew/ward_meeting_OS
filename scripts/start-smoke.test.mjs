import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { once } from "node:events";
import test from "node:test";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { toJSON } from "seroval";
import nodemailer from "nodemailer";
import { agendaFieldGroups, buildAgendaPatch } from "../lib/data/agenda-form-fields.ts";
import { invalidateAdminTableViews } from "../src/features/admin/admin-grid-cache.ts";
import { invalidateAnnouncementGrids, invalidateAnnouncementViews } from "../src/features/announcements/announcement-cache.ts";
import { invalidateWardEventViews } from "../src/features/events/event-cache.ts";
import { invalidateAgendaGrids, invalidateAgendaViews, invalidateMeetingAccessViews, invalidateMeetingCancellationTargets, invalidateMeetingSchedule, invalidateSacramentPlanning } from "../src/features/meetings/meeting-cache.ts";
import { invalidateReminderViews } from "../src/features/reminders/reminder-cache.ts";
import { invalidateTeachingChanges } from "../src/features/teaching/teaching-cache.ts";
import { invalidateYouthActivitySchedule } from "../src/features/youth-activities/youth-activity-cache.ts";

test("agenda patches leave unchanged groups alone when a field is omitted", () => {
  const form = new FormData();
  form.set("meeting_id", "edited");
  form.set("note::devotional::text", "Original note");
  const groups = [{ "note::devotional::text": "Original note", "note::devotional::person": "fixture-person" }];

  const unchanged = buildAgendaPatch(form, groups);
  assert.equal(unchanged.has("note::devotional::text"), false);
  assert.deepEqual(JSON.parse(unchanged.get("agenda_baseline")), {});

  form.set("note::devotional::text", "");
  const cleared = buildAgendaPatch(form, groups);
  assert.equal(cleared.get("note::devotional::text"), "");
  assert.equal(cleared.has("note::devotional::person"), false);
  assert.deepEqual(JSON.parse(cleared.get("agenda_baseline")), { "note::devotional::text": "Original note" });
});

test("agenda edits submit only the independently editable field", () => {
  const cases = [
    {
      row: { kind: "person_text", personField: "note::devotional::person", personValue: "assigned",
        textField: "note::devotional::text", textValue: "Original" },
      field: "note::devotional::text",
    },
    {
      row: { kind: "speaker", personField: "speaker::adults::speaker_1::person", personValue: "assigned",
        guestField: "speaker::adults::speaker_1::guest", guestValue: "",
        topicField: "speaker::adults::speaker_1::topic", topicValue: "Original" },
      field: "speaker::adults::speaker_1::topic",
    },
    {
      row: { kind: "stake_business", toggleField: "planning::has_stake_business", hasStakeBusiness: true,
        announcerField: "planning::stake_business", announcerValue: "Original" },
      field: "planning::stake_business",
    },
  ];
  for (const { row, field } of cases) {
    const groups = agendaFieldGroups(row);
    const form = new FormData();
    for (const [key, value] of groups.flatMap(Object.entries)) form.set(key, value);
    form.set(field, "Revised");

    const patch = buildAgendaPatch(form, groups);

    assert.deepEqual([...patch.keys()], ["meeting_id", field, "agenda_baseline"]);
    assert.equal(patch.get(field), "Revised");
    assert.deepEqual(JSON.parse(patch.get("agenda_baseline")), { [field]: "Original" });
  }
});

test("Sacrament speaker edits refresh the meeting, history, and the edited admin table", async () => {
  const client = new QueryClient();
  const table = "sacrament_speakers_youth";
  const affected = [
    ["meetings", "edited", "planning"], ["meetings", "edited", "public-program"],
    ["speaker-prayer-history"], ["admin-grid", table],
  ];
  const unrelated = [["meetings", "other", "planning"], ["admin-grid", "sacrament_speakers_adults"]];
  for (const queryKey of [...affected, ...unrelated]) client.setQueryData(queryKey, "before the edit");

  await invalidateSacramentPlanning(client, "edited", [table]);

  for (const key of affected) assert.equal(client.getQueryState(key)?.isInvalidated, true, key.join("/"));
  for (const key of unrelated) assert.equal(client.getQueryState(key)?.isInvalidated, false, key.join("/"));
  client.clear();
});

test("ward event edits refresh the calendar, workspace, and event lists containing ward events", async () => {
  const client = new QueryClient();
  const affected = [["calendar", 2026, 12], ["ward-events"], ["scheduled-events", "both"], ["scheduled-events", "ward"]];
  const youthOnly = ["scheduled-events", "youth"];
  for (const key of [...affected, youthOnly]) client.setQueryData(key, "before the edit");

  await invalidateWardEventViews(client);

  for (const key of affected) assert.equal(client.getQueryState(key)?.isInvalidated, true, key.join("/"));
  assert.equal(client.getQueryState(youthOnly)?.isInvalidated, false);
  client.clear();
});

test("calling changes make the next agenda form read fresh options", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const options = {
    queryKey: ["agenda-submission-options"],
    queryFn: async () => ["ward-council"],
  };
  client.setQueryData(options.queryKey, ["youth-council"]);
  client.setQueryData(["home"], "old meeting shortcuts");
  client.setQueryData(["meeting-dashboard", { type: "youth-council" }], "old dashboard");

  await invalidateMeetingAccessViews(client);

  assert.deepEqual(await client.fetchQuery(options), ["ward-council"]);
  assert.equal(client.getQueryState(["home"])?.isInvalidated, true);
  assert.equal(client.getQueryState(["meeting-dashboard", { type: "youth-council" }])?.isInvalidated, true);
  client.clear();
});

test("teaching changes refresh all date ranges for the edited class and the admin grid", async () => {
  const client = new QueryClient();
  const affected = [
    ["teaching-schedules", "youth-view", {}], ["teaching-schedules", "youth-edit", { class: "Deacons" }],
    ["teaching-schedules", "youth-edit", { class: "Deacons", through: "2026-12-31" }],
    ["teaching-schedules", "youth-edit", { class: "Deacons", through: "2027-03-31" }],
    ["admin-grid", "teaching_assignments", "admin"],
  ];
  const otherClass = ["teaching-schedules", "youth-edit", { class: "Teachers", through: "2026-12-31" }];
  for (const key of [...affected, otherClass]) client.setQueryData(key, "before the change");

  await invalidateTeachingChanges(client, "Deacons");

  for (const key of affected) assert.equal(client.getQueryState(key)?.isInvalidated, true, key.join("/"));
  assert.equal(client.getQueryState(otherClass)?.isInvalidated, false);
  client.clear();
});

test("admin table edits invalidate dependent application views", async () => {
  const client = new QueryClient();
  const program = ["meetings", "meeting", "public-program"];
  const history = ["speaker-prayer-history"];
  const site = ["site-details"];
  const teaching = ["teaching-schedules", "youth-edit", { class: "Deacons" }];
  const cases = [
    ["sacrament_assignments", [program, history]],
    ["hymnal_songs", [program]],
    ["ward_settings", [site, program]],
    ["teaching_assignments", [teaching]],
  ];
  for (const [table, affected] of cases) {
    for (const key of [program, history, site, teaching]) client.setQueryData(key, "previous value");
    await invalidateAdminTableViews(client, table);
    for (const key of [program, history, site, teaching]) {
      assert.equal(client.getQueryState(key)?.isInvalidated, affected.includes(key), `${table}: ${key.join("/")}`);
    }
    client.clear();
  }
});

test("meeting generation and cancellation windows refresh the affected schedules", async () => {
  const groups = [
    ["meeting_type_slugs", "sacrament-meeting", [["meeting-dashboard"], ["meetings", "meeting", "public-program"], ["home"]]],
    ["cancel_youth_activities", "on", [["youth-activity-view", "upcoming", true], ["class-activity-page", { class: "Deacons" }], ["scheduled-events", "upcoming"]]],
    ["cancel_second_hour_classes", "on", [["teaching-schedules", "youth-view"], ["teaching-schedules", "youth-edit"]]],
  ];
  const calendar = ["calendar", 2026, 12];
  const client = new QueryClient();

  for (const [field, value, affected] of groups) {
    const form = new FormData();
    form.set(field, value);
    for (const key of [...groups.flatMap(([, , keys]) => keys), calendar]) client.setQueryData(key, "before the window");
    await invalidateMeetingCancellationTargets(client, form);
    for (const key of affected) assert.equal(client.getQueryState(key)?.isInvalidated, true, key.join("/"));
    assert.equal(client.getQueryState(calendar)?.isInvalidated, field !== "cancel_second_hour_classes");
    client.clear();
  }

  const generated = [...groups[0][2], calendar];
  for (const key of generated) client.setQueryData(key, "before generation");
  await invalidateMeetingSchedule(client);
  for (const key of generated) assert.equal(client.getQueryState(key)?.isInvalidated, true, key.join("/"));
  client.clear();
});

test("youth schedule writes invalidate class plans, combined activities, and calendar views", async () => {
  const client = new QueryClient();
  const affected = [
    ["youth-activity-view", "combined-ym-yw", false], ["youth-activity-view", "upcoming", true],
    ["class-activity-page", { class: "Deacons" }], ["class-activity-page", { class: "Deacons", through: "2026-12-31" }],
    ["scheduled-events", "upcoming"], ["calendar", 2026, 12],
  ];
  const unrelated = ["reminders"];
  for (const key of [...affected, unrelated]) client.setQueryData(key, "before the schedule change");

  await invalidateYouthActivitySchedule(client);

  for (const key of affected) assert.equal(client.getQueryState(key)?.isInvalidated, true, key.join("/"));
  assert.equal(client.getQueryState(unrelated)?.isInvalidated, false);
  client.clear();
});

test("class activity writes refresh the active route query", async () => {
  const client = new QueryClient();
  const queryKey = ["class-activity-page", { class: "Deacons", through: "2026-12-31" }];
  const observer = new QueryObserver(client, {
    queryKey, staleTime: Infinity, initialData: { rows: ["Original activity"] },
    queryFn: async () => ({ rows: ["Saved activity"] }),
  });
  const unsubscribe = observer.subscribe(() => {});
  try {
    await invalidateYouthActivitySchedule(client);
    assert.deepEqual(observer.getCurrentResult().data, { rows: ["Saved activity"] });
  } finally {
    unsubscribe();
    client.clear();
  }
});

test("reminder writes invalidate the list, editor, and admin grid", async () => {
  const client = new QueryClient();
  const affected = [
    ["reminders"], ["reminders", "form", "edited-reminder"],
    ["admin-grid", "reminders", "admin"],
  ];
  const unrelated = ["admin-grid", "agenda_items", "admin"];
  for (const key of [...affected, unrelated]) client.setQueryData(key, "before the write");

  await invalidateReminderViews(client);

  for (const key of affected) assert.equal(client.getQueryState(key)?.isInvalidated, true, key.join("/"));
  assert.equal(client.getQueryState(unrelated)?.isInvalidated, false);
  client.clear();
});

test("announcement writes invalidate public, planner, and grid caches", async () => {
  const client = new QueryClient();
  const affected = [
    ["announcements", "public"], ["announcements", "inbox"], ["announcements", "editor", "changed"],
    ["calendar", 2026, 12], ["meetings", "meeting", "collaborative"],
    ["admin-grid", "announcements", "announcements"],
    ["admin-grid", "announcements", "admin"],
  ];
  const unrelated = ["admin-grid", "people", "admin"];
  for (const key of [...affected, unrelated]) client.setQueryData(key, "before the write");

  await Promise.all([invalidateAnnouncementViews(client), invalidateAnnouncementGrids(client)]);

  for (const key of affected) assert.equal(client.getQueryState(key)?.isInvalidated, true, key.join("/"));
  assert.equal(client.getQueryState(unrelated)?.isInvalidated, false);
  client.clear();
});

const programId = "9ac06f74-5280-42a8-8fdb-aac325bbbc20";

test("agenda assignments refresh the inbox, dashboard, grid, and destination meeting", async () => {
  const client = new QueryClient();
  const affected = [
    ["announcements", "inbox"], ["meeting-dashboard", { past: false }],
    ["admin-grid", "agenda_items", "admin"],
    ["meetings", programId, "collaborative"],
  ];
  const otherMeeting = ["meetings", "other-meeting", "collaborative"];
  const publicAnnouncements = ["announcements", "public"];
  for (const key of [...affected, otherMeeting, publicAnnouncements]) client.setQueryData(key, "before the assignment");

  await Promise.all([invalidateAgendaViews(client, [programId]), invalidateAgendaGrids(client)]);

  for (const key of affected) assert.equal(client.getQueryState(key)?.isInvalidated, true, key.join("/"));
  assert.equal(client.getQueryState(otherMeeting)?.isInvalidated, false);
  assert.equal(client.getQueryState(publicAnnouncements)?.isInvalidated, false);

  await invalidateAgendaViews(client, "all");
  assert.equal(client.getQueryState(otherMeeting)?.isInvalidated, true);
  client.clear();
});
const bishopricId = "9ac06f74-5280-42a8-8fdb-aac325bbbc24";
const newCouncilId = "9ac06f74-5280-42a8-8fdb-aac325bbbc25";
const historyPersonId = "9ac06f74-5280-42a8-8fdb-aac325bbbc34";
const historyEntryId = "9ac06f74-5280-42a8-8fdb-aac325bbbc35";
const rabnmId = "9ac06f74-5280-42a8-8fdb-aac325bbbc36";
const wardEventId = "9ac06f74-5280-42a8-8fdb-aac325bbbc37";
const wardRuleId = "9ac06f74-5280-42a8-8fdb-aac325bbbc38";
const youthActivityId = "9ac06f74-5280-42a8-8fdb-aac325bbbc39";
const youthRotationId = "9ac06f74-5280-42a8-8fdb-aac325bbbc40";
const youthRuleId = "9ac06f74-5280-42a8-8fdb-aac325bbbc41";
const youthCancellationId = "9ac06f74-5280-42a8-8fdb-aac325bbbc42";
const reminderId = "9ac06f74-5280-42a8-8fdb-aac325bbbc30";
const privateReminderId = "9ac06f74-5280-42a8-8fdb-aac325bbbc31";
const reminderCallingId = "9ac06f74-5280-42a8-8fdb-aac325bbbc32";
const cancellationId = "9ac06f74-5280-42a8-8fdb-aac325bbbc29";
const scheduleRuleId = "9ac06f74-5280-42a8-8fdb-aac325bbbc28";
const councilTypeId = "9ac06f74-5280-42a8-8fdb-aac325bbbc26";
const unassignedId = "9ac06f74-5280-42a8-8fdb-aac325bbbc27";
const councilId = "9ac06f74-5280-42a8-8fdb-aac325bbbc23";
const editableId = "9ac06f74-5280-42a8-8fdb-aac325bbbc22";
const cancelledId = "9ac06f74-5280-42a8-8fdb-aac325bbbc21";

const managedAnnouncementId = "9ac06f74-5280-42a8-8fdb-aac325bbbc33";

const announcement = {
  id: "fixture-announcement",
  title: "Fixture announcement",
  body: "A public notice for this test.",
  start_date: null,
  start_time: null,
  end_date: null,
  end_time: null,
  recurrence: null,
};

test("Start serves public announcements and account routes", async (t) => {
  const reminderMessages = [];
  let rejectReminderRecipients = false;
  t.mock.method(nodemailer, "createTransport", () => ({
    sendMail: async (message) => {
      reminderMessages.push(message);
      return { accepted: [message.to, ...(!rejectReminderRecipients ? message.bcc.map(({ address }) => address) : [])] };
    },
  }));
  const previousMailUser = process.env.GMAIL_SMTP_USER;
  const previousMailPassword = process.env.GMAIL_SMTP_APP_PASSWORD;
  process.env.GMAIL_SMTP_USER = "sender@example.test";
  process.env.GMAIL_SMTP_APP_PASSWORD = "fixture-password";
  const requests = [];
  const submittedItems = [];
  let canManageRabnm = false;
  let canAdminTemplates = false;
  const newBishopricActions = [];
  const agendaTypeId = "70000000-0000-0000-0000-000000000001";
  const agendaElementId = "70000000-0000-0000-0000-000000000002";
  const agendaEdits = [];
  const announcementBlockId = "80000000-0000-0000-0000-000000000001";
  const anotherAnnouncementBlockId = "80000000-0000-0000-0000-000000000002";
  const pullableId = "80000000-0000-0000-0000-000000000003";
  const pullableNotice = { ...announcement, id: pullableId, title: "Fixture block announcement", status: "published", body: "Fixture announcement details" };
  const meetingPullEdits = [];
  let placedBlock = null;
  const formatWrites = [];
  const visitorWrites = [];
  const visitingRows = [];
  let meetingFormat = "standard";
  const agendaElement = { id: agendaElementId, key: "announcements", label: "Fixture announcement block",
    resolution_kind: "text", sort_order: 10, repeatable: false, max_slots: null };
  let rabnmPlan = null;
  const rabnmActions = [];
  let managedAnnouncement = null;
  let canAddAnnouncement = false;
  let canManageAnnouncements = false;
  let canAdminAnnouncements = false;
  let canEnterMusic = false;
  let canSeeHistory = false;
  let canSendMeetingReminders = false;
  let reminderMeetingCancelled = false;
  let canManageCallings = false;
  let peopleAdminGrants = [];
  const keepPersonId = "60000000-0000-0000-0000-000000000001";
  const duplicatePersonId = "60000000-0000-0000-0000-000000000002";
  const archivedPersonId = "60000000-0000-0000-0000-000000000003";
  const pendingLoginId = "60000000-0000-0000-0000-000000000004";
  const peopleAdminWrites = [];
  const callingGrantWrites = [];
  const callingGrants = new Map();
  const adminPeople = [
    { id: keepPersonId, name: "Fixture person to keep", active: true, archived_at: null, profile_id: null },
    { id: duplicatePersonId, name: "Fixture duplicate person", active: true, archived_at: null, profile_id: null },
    { id: archivedPersonId, name: "Fixture archived person", active: true, archived_at: "2026-12-06T00:00:00Z", profile_id: null },
  ];
  let canManageRotations = false;
  const prayerRotationId = "50000000-0000-0000-0000-000000000001";
  const prayerMemberId = "50000000-0000-0000-0000-000000000002";
  const rotationCallingId = "50000000-0000-0000-0000-000000000003";
  const prayerCalling = { id: rotationCallingId, name: "Fixture council secretary", active: true, current_holder_id: historyPersonId };
  const gridWrites = [];
  const rotationOrderWrites = [];
  let canPlanCallings = false;
  const wardCallingPlanId = "4010f5d4-e3d4-4ab2-9c15-e10b57255990";
  const wardCallingItemId = "3e8e3fb9-5d49-423a-9761-e8db99e82254";
  let wardCallingPlaced = false;
  const firstWardRecognition = "33bc9773-539b-4bb8-ae50-a00d189b5a96";
  const secondWardRecognition = "54caba9c-1ad7-42fd-b8b2-2877f2a250ce";
  let recognitions = [];
  let savedWardBusinessOrder = ["new_calling", "rabnm", "release"];
  const callingChanges = [];
  const callingPatches = [];
  const callingId = "4d1858d3-4b63-45b8-9854-ef1dfdd983e4";
  const roster = [{ id: callingId, name: "Fixture ward clerk", title_prefix: null, active: true,
    current_holder_id: "fixture-person", people: { name: "Fixture Member" } }];
  let includeArchivedHistory = false;
  let historyRow = null;
  let dueFlag = null;
  const pastedMusic = [];
  let lastAnnouncementPatch;
  let rejectAnnouncementWrite = false;
  const announcementStorage = [];
  const archiveAttempts = [];
  const feedbackReports = [];
  const feedbackImages = new Set();
  let failFeedbackInsert = false;
  let failProgramMusic = false;
  let failAnnouncementRead = false;
  let failCalendarMeetings = false;
  let failPersonalCalendar = false;
  let failMeetingMembership = false;
  let failHomeProgram = false;
  let placementRuns = 0;
  let failPlacement = false;
  let archiveRows = [];
  const archivedImages = new Set();
  let cleanupUnavailable = true;
  let failArchive = true;
  let reminder = null;
  let reminderWrites = 0;
  const meetingUpdates = [];
  const agendaAssignments = [];
  const createdMeetings = [];
  let canConduct = false;
  let canPlan = true;
  let canManageSchedule = false;
  let canManageYouthActivities = false;
  const youthActivityWrites = [];
  let classFixtureDate;
  let youthRule;
  let youthCancellation;
  let rotationMonths = [];
  let weeklyTypes = [];
  let canManageWardEvents = false;
  let wardEvent = null;
  let wardEventRule = null;
  const wardGeneration = [];
  let canTeachDeacons = false;
  const teachingSaves = [];
  let teachingRow = null;
  let canManageCancellations = false;
  let cancellationWindow = null;
  const cancellationWrites = [];
  let scheduleRule = null;
  const generatedMeetings = [];
  const priorAgendaId = "e10ab5f0-a35f-4704-94bf-e00d200034fe";
  const reviewEarly = "a4a1abbb-d52c-44cf-9a12-285d09c4601d";
  const reviewLate = "c0fb1747-2d21-4d89-9bd4-24eb4eedfdc2";
  let savedReview = [];
  const agendaStructureEdits = [];
  let sacramentPrayerAssignment = null;
  let meetingPublished = false;
  let sacramentDevotional = "Fixture original agenda note";
  let competingDevotionalSave = null;
  let councilAgendaNote = "Fixture private devotional notes";
  let canEditCouncilAgenda = false;
  let councilFeature = "ward_council_viewing";
  let councilStage = "planning";
  const upstream = createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    requests.push({ method: req.method, url });
    res.setHeader("Content-Type", "application/json");
    if (url.pathname === "/rest/v1/rpc/edit_rabnm_plan") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const payload = JSON.parse(Buffer.concat(chunks).toString());
      rabnmActions.push(payload);
      if (payload.p_action === "create") rabnmPlan = {
        id: rabnmId, type: payload.p_type, detail: payload.p_detail, baby_name: payload.p_baby_name,
        event_date: payload.p_event_date, planned_meeting_date: payload.p_planned_date,
        announced_meeting_id: null, sacrament_rabnm_planning_people: [],
      };
      if (payload.p_action === "place") rabnmPlan.announced_meeting_id = payload.p_meeting_id;
      if (payload.p_action === "return") rabnmPlan.announced_meeting_id = null;
      if (payload.p_action === "remove") rabnmPlan = null;
      res.end(JSON.stringify(rabnmId));
      return;
    }
    if (url.pathname === "/rest/v1/sacrament_rabnm_planning") {
      const meeting = url.searchParams.get("announced_meeting_id");
      const matches = rabnmPlan && meeting === (rabnmPlan.announced_meeting_id ? `eq.${rabnmPlan.announced_meeting_id}` : "is.null");
      res.end(JSON.stringify(matches ? [rabnmPlan] : []));
      return;
    }
    if (url.pathname === "/rest/v1/rpc/save_ward_business_section_order") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const edit = JSON.parse(Buffer.concat(chunks).toString());
      assert.deepEqual(edit.p_expected, savedWardBusinessOrder);
      savedWardBusinessOrder = edit.p_order;
      res.end("null");
      return;
    }
    if (url.pathname === "/rest/v1/ward_settings") {
      if (url.searchParams.get("select") === "ward_business_section_order") {
        res.end(JSON.stringify([{ ward_business_section_order: savedWardBusinessOrder }]));
        return;
      }
      res.end(JSON.stringify([{ ward_name: "Fixture" }]));
      return;
    }
    if (url.pathname.startsWith("/storage/v1/object/feedback-images")) {
      if (req.method === "POST") {
        req.resume();
        const path = url.pathname.split("/").at(-1);
        feedbackImages.add(path);
        res.end(JSON.stringify({ Key: `feedback-images/${path}` }));
        return;
      }
      if (req.method === "DELETE") {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        for (const path of JSON.parse(Buffer.concat(chunks).toString()).prefixes) feedbackImages.delete(path);
        res.end("[]");
        return;
      }
    }
    if (url.pathname === "/rest/v1/feedback" && req.method === "POST") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      if (failFeedbackInsert) {
        res.writeHead(500).end(JSON.stringify({ code: "XX000", message: "Fixture feedback insert failure" }));
        return;
      }
      feedbackReports.push(JSON.parse(Buffer.concat(chunks).toString()));
      res.writeHead(201).end();
      return;
    }
    if (url.pathname.startsWith("/storage/v1/object/announcement-images")) {
      if (req.method === "POST") {
        req.resume();
        const path = url.pathname.split("/").at(-1);
        announcementStorage.push({ operation: "upload", path });
        res.end(JSON.stringify({ Key: `announcement-images/${path}` }));
        return;
      }
      if (req.method === "DELETE") {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const { prefixes } = JSON.parse(Buffer.concat(chunks).toString());
        for (const path of prefixes) announcementStorage.push({ operation: "remove", path });
        if (cleanupUnavailable && prefixes.includes("cleanup-unavailable.png")) {
          res.writeHead(503).end(JSON.stringify({ message: "Fixture storage unavailable" }));
          return;
        }
        res.end("[]");
        return;
      }
    }
    if (url.searchParams.get("meeting_id") === `eq.${programId}`) {
      if (url.pathname === "/rest/v1/meeting_planned_elements") {
        res.end(JSON.stringify([{ id: announcementBlockId, element_id: "fixture-announcement", sort_order: 0, slot_count: null,
          meeting_elements: { key: "announcements", label: "Announcements", resolution_kind: "none" } }]));
        return;
      }
      if (url.pathname === "/rest/v1/sacrament_announcement_pulls") {
        res.end(JSON.stringify([{ announcement_id: pullableId, planned_element_id: announcementBlockId, sort_order: 10,
          announcements: { ...pullableNotice, title: "Archived fixture notice", status: "archived" } }]));
        return;
      }
    }
    if (url.pathname === "/rest/v1/sacrament_announcement_pulls") {
      const rows = placedBlock && url.searchParams.get("meeting_id") === `eq.${editableId}`
        ? [{ announcement_id: pullableId, planned_element_id: placedBlock, sort_order: 10, announcements: pullableNotice }]
        : [];
      res.end(JSON.stringify(rows));
      return;
    }
    if (url.pathname === "/rest/v1/rpc/edit_sacrament_announcements") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString());
      meetingPullEdits.push(body);
      if (body.p_action === "add") placedBlock = body.p_block_id;
      if (body.p_action === "remove") placedBlock = null;
      res.end("null");
      return;
    }
    if (url.pathname === "/rest/v1/collaborative_announcement_order") {
      res.end(JSON.stringify(savedReview));
      return;
    }
    if (url.pathname === "/rest/v1/rpc/save_collaborative_announcement_order") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const { p_order } = JSON.parse(Buffer.concat(chunks).toString());
      savedReview = p_order.map((announcement_id, index) => ({ announcement_id, sort_order: (index + 1) * 10 }));
      res.end("null");
      return;
    }
    if (url.pathname === "/rest/v1/rpc/place_ready_calling_changes") {
      assert.equal(req.headers.apikey, "fixture-service-key");
      placementRuns += 1;
      if (failPlacement) res.writeHead(500).end(JSON.stringify({ code: "XX000", message: "Fixture Ward Business failure" }));
      else res.end(placementRuns === 1 ? "2" : "0");
      return;
    }
    if (url.pathname === "/rest/v1/announcement_image_cleanup") {
      assert.equal(req.headers.apikey, "fixture-service-key");
      if (req.method === "GET") {
        res.end(JSON.stringify([...archivedImages].map((image_url) => ({ image_url }))));
        return;
      }
      if (req.method === "DELETE") {
        archivedImages.delete(url.searchParams.get("image_url")?.slice(3));
        res.writeHead(204).end();
        return;
      }
    }
    if (url.pathname === "/rest/v1/announcements") {
      if (failAnnouncementRead && req.method === "GET") {
        res.writeHead(500).end(JSON.stringify({ code: "XX000", message: "Fixture announcement read failure" }));
        return;
      }
      if (url.searchParams.get("select") === "id,title,where_announced,start_date,start_time,end_date,end_time,recurrence") {
        const council = { where_announced: "Ward Council Meeting", start_time: null, end_date: null, end_time: null, recurrence: null };
        res.end(JSON.stringify([
          { ...council, id: reviewLate, title: "Fixture late review", start_date: "2099-06-02" },
          { ...council, id: reviewEarly, title: "Fixture early review", start_date: "2099-06-01" },
          { ...council, id: priorAgendaId, title: "Fixture expired review", start_date: "2000-01-01" },
        ]));
        return;
      }
      if (req.headers.apikey === "fixture-service-key") {
        if (req.method === "GET") {
          res.end(JSON.stringify(archiveRows.filter(({ status }) => status === "published")));
          return;
        }
        if (req.method === "PATCH") {
          const id = url.searchParams.get("id")?.slice(3);
          const row = archiveRows.find((item) => item.id === id);
          archiveAttempts.push({ id, search: url.searchParams });
          if (id === "sweep-postponed") row.end_date = "2099-01-01";
          if (id === "sweep-retry" && failArchive) {
            res.writeHead(500).end(JSON.stringify({ code: "XX000", message: "Fixture archive failure" }));
            return;
          }
          const fields = ["status", "start_date", "end_date", "start_time", "end_time", "image_url", "recurrence"];
          if (!row || !fields.every((field) => url.searchParams.get(field) === (row[field] === null ? "is.null" : `eq.${row[field]}`))) {
            res.end("[]");
            return;
          }
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          const patch = JSON.parse(Buffer.concat(chunks).toString());
          if (row.image_url && patch.status === "archived" && patch.image_url === null) archivedImages.add(row.image_url);
          Object.assign(row, patch);
          res.end(JSON.stringify([{ id }]));
          return;
        }
      }

      if (req.method === "POST" || req.method === "PATCH") {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        if (rejectAnnouncementWrite) {
          res.writeHead(400).end(JSON.stringify({ code: "23514", message: "Fixture rejected write" }));
          return;
        }
        lastAnnouncementPatch = JSON.parse(Buffer.concat(chunks).toString());
        managedAnnouncement = { ...managedAnnouncement, ...lastAnnouncementPatch, id: managedAnnouncementId };
        res.end(JSON.stringify([{ id: managedAnnouncementId }]));
        return;
      }
      if (url.searchParams.get("order") === "title.asc" && url.searchParams.get("status") === "eq.published") {
        res.end(JSON.stringify([pullableNotice, { ...pullableNotice, id: "expired-pull", title: "Lapsed block announcement", start_date: "2000-01-01" }]));
        return;
      }
      if (url.searchParams.get("id") === `eq.${managedAnnouncementId}` || !url.searchParams.has("status")) {
        res.end(JSON.stringify(managedAnnouncement ? [managedAnnouncement] : []));
        return;
      }
      res.end(JSON.stringify([
        ...(managedAnnouncement?.status === "published" ? [managedAnnouncement] : []),
        announcement,
        { ...announcement, id: "expired", title: "Expired notice", start_date: "2000-01-01" },
        { ...announcement, id: "ongoing", title: "Ongoing notice", start_date: "2000-01-01", recurrence: "weekly" },
      ]));
      return;
    }
    if (["/rest/v1/ward_events", "/rest/v1/ward_event_schedule_rules", "/rest/v1/rpc/generate_ward_event_rows"].includes(url.pathname)) {
      const isEvent = url.pathname.endsWith("/ward_events");
      const isGeneration = url.pathname.endsWith("generate_ward_event_rows");
      if (req.method === "POST" || req.method === "PATCH") {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const fields = JSON.parse(Buffer.concat(chunks).toString());
        if (isGeneration) {
          const fresh = fields.p_candidates.filter((candidate) => !wardGeneration.some((event) =>
            candidate.title === event.title && candidate.event_date === event.event_date));
          wardGeneration.push(...fresh);
          res.end(JSON.stringify(fresh.length));
          return;
        }
        if (isEvent) wardEvent = { ...wardEvent, ...fields, id: wardEventId };
        else wardEventRule = { active: true, ...wardEventRule, ...fields, id: wardRuleId };
        res.end(JSON.stringify([{ id: isEvent ? wardEventId : wardRuleId }]));
        return;
      }
      if (req.method === "DELETE") {
        if (isEvent) wardEvent = null;
        else wardEventRule = null;
        res.end(JSON.stringify([{ id: isEvent ? wardEventId : wardRuleId }]));
        return;
      }
      const rows = isEvent ? [{ id: "fixture-ward", status: "published", event_date: "2026-12-05", title: "Fixture ward event" }] : [];
      if (isEvent && wardEvent && (wardEvent.status === "published" || !url.searchParams.has("status"))) rows.push(wardEvent);
      if (!isEvent && wardEventRule) rows.push(wardEventRule);
      res.end(JSON.stringify(rows));
      return;
    }
    if (url.pathname === "/rest/v1/meeting_schedule_rules") {
      if (req.method === "DELETE") {
        scheduleRule = null;
        res.writeHead(204).end();
        return;
      }
      if (req.method === "POST" || req.method === "PATCH") {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const fields = JSON.parse(Buffer.concat(chunks).toString());
        scheduleRule = {
          id: scheduleRuleId,
          active: true,
          meeting_types: { slug: "ward-council", name: "Fixture Ward Council" },
          ...scheduleRule,
          ...fields,
        };
        res.end(JSON.stringify([{ id: scheduleRuleId }]));
        return;
      }
      res.end(JSON.stringify(scheduleRule ? [scheduleRule] : []));
      return;
    }
    if (url.pathname === "/rest/v1/meeting_cancellations") {
      if (req.method === "POST") {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        cancellationWindow = { id: cancellationId, ...JSON.parse(Buffer.concat(chunks).toString()) };
        res.writeHead(201).end();
        return;
      }
      if (req.method === "DELETE") {
        cancellationWindow = null;
        res.writeHead(204).end();
        return;
      }
      res.end(JSON.stringify(cancellationWindow ? [cancellationWindow] : []));
      return;
    }
    if ((["/rest/v1/meetings", "/rest/v1/youth_activities", "/rest/v1/teaching_assignments"].includes(url.pathname)
      && url.searchParams.get("cancelled") === "eq.false" && req.method === "PATCH")
      || (url.pathname === "/rest/v1/teaching_assignments" && req.method === "POST")) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      cancellationWrites.push({ url, body: JSON.parse(Buffer.concat(chunks).toString()) });
      res.writeHead(204).end();
      return;
    }
    if (url.pathname === "/rest/v1/rpc/save_teaching_schedule") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const data = JSON.parse(Buffer.concat(chunks).toString());
      teachingSaves.push(data);
      const change = data.p_changes[0];
      if (change) teachingRow = { ...change.next, class_name: data.p_class, class_date: change.date };
      res.end("null");
      return;
    }
    if (url.pathname === "/rest/v1/teaching_assignments" && req.method === "GET") {
      res.end(JSON.stringify(teachingRow && url.searchParams.get("class_name")?.includes(teachingRow.class_name) ? [teachingRow] : []));
      return;
    }
    if (url.pathname === "/rest/v1/rpc/archive_completed_meetings") {
      assert.equal(req.headers.apikey, "fixture-service-key");
      res.end("0");
      return;
    }
    if (url.pathname === "/rest/v1/rpc/meetings_with_real_activity") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      assert.deepEqual(JSON.parse(Buffer.concat(chunks).toString()).p_meeting_ids, [councilId]);
      res.end("[]");
      return;
    }
    if (url.pathname === "/rest/v1/meetings") {
      if (failHomeProgram && url.searchParams.get("select") === "id,meeting_types!inner(slug)" &&
          url.searchParams.get("meeting_types.slug") === "eq.sacrament-meeting") {
        res.writeHead(500).end(JSON.stringify({ code: "XX000", message: "Fixture home program failure" }));
        return;
      }
      if (failPersonalCalendar && url.searchParams.get("select") === "id,date,cancelled,cancellation_note,meeting_types!inner(slug)") {
        res.writeHead(500).end(JSON.stringify({ code: "XX000", message: "Fixture personal meetings failure" }));
        return;
      }
      if (url.searchParams.get("select") === "id,date,cancellation_note,meeting_types!inner(slug)" && url.searchParams.get("cancelled") === "eq.true") {
        if (failCalendarMeetings) {
          res.writeHead(500).end(JSON.stringify({ code: "XX000", message: "Fixture calendar meeting failure" }));
          return;
        }
        res.end(JSON.stringify([{ id: cancelledId, date: "2026-12-06", cancellation_note: "snow" }]));
        return;
      }
      if (url.searchParams.get("select") === "id,date" && url.searchParams.get("date")?.startsWith("lt.")) {
        res.end(JSON.stringify([{ id: priorAgendaId, date: "2026-11-29" }]));
        return;
      }
      if (url.searchParams.get("meeting_type_id") === "eq.fixture-history-type") {
        res.end(JSON.stringify(includeArchivedHistory ? [{ id: programId, date: "2026-12-06" }] : []));
        return;
      }

      if (req.method === "PATCH" && url.searchParams.get("id") === `eq.${councilId}`) {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        meetingUpdates.push(JSON.parse(Buffer.concat(chunks).toString()));
        res.end(JSON.stringify([{ id: councilId }]));
        return;
      }
      if (canManageRotations && url.searchParams.get("select") === "id,date,meeting_types!inner(slug)" &&
          url.searchParams.get("meeting_types.slug") === "eq.ward-council") {
        res.end(JSON.stringify([{ id: councilId, date: "2099-12-06", meeting_types: { slug: "ward-council" } }]));
        return;
      }
      if (url.searchParams.get("select") === "id,date,time_of_day,meeting_type_id,meeting_types!inner(slug)") {
        const id = url.searchParams.get("id");
        res.end(JSON.stringify(reminderMeetingCancelled || (id && id !== `eq.${councilId}`) ? [] : [{
          id: councilId, date: "2099-12-06", time_of_day: "10:30:00", meeting_type_id: councilTypeId,
          meeting_types: { slug: "ward-council" },
        }]));
        return;
      }
      if (url.searchParams.has("meeting_types.slug") && url.searchParams.has("order")) {
        res.end(JSON.stringify([
          { id: councilId, date: url.searchParams.has("date") ? "2099-12-06" : "2000-12-06", stage: councilStage, meeting_types: { slug: "ward-council", name: "Fixture Ward Council" } },
          { id: bishopricId, date: "2099-12-06", stage: "planning", meeting_types: { slug: "bishopric-meeting", name: "Fixture Bishopric Meeting" } },
        ]));
        return;
      }
      if (req.method === "POST") {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const payload = JSON.parse(Buffer.concat(chunks).toString());
        if (Array.isArray(payload)) {
          generatedMeetings.push(...payload);
          res.writeHead(201).end(JSON.stringify(payload.map(({ date }) => ({ id: newCouncilId, date }))));
          return;
        }
        createdMeetings.push(payload);
        res.writeHead(201).end(JSON.stringify({ id: newCouncilId }));
        return;
      }
      if (url.searchParams.get("meeting_type_id") === `eq.${councilTypeId}`) {
        if (url.searchParams.get("select") === "date") {
          res.end(JSON.stringify(generatedMeetings.map(({ date }) => ({ date }))));
          return;
        }
        const exists = url.searchParams.get("date") === "eq.2026-12-06";
        res.end(JSON.stringify(exists ? [{ id: councilId }] : []));
        return;
      }
      if (!url.searchParams.has("id") && url.searchParams.get("meeting_types.slug") === "eq.sacrament-meeting") {
        res.end(JSON.stringify([{ id: editableId, date: "2099-12-06", meeting_types: { slug: "sacrament-meeting", name: "Sacrament Meeting" } }]));
        return;
      }
      if (url.searchParams.get("meeting_types.slug") === "eq.ward-council" &&
          url.searchParams.get("date") === "eq.2026-12-06") {
        res.end(JSON.stringify([{ id: councilId }]));
        return;
      }
      const id = url.searchParams.get("id");
      if (id === `eq.${councilId}` || id === `eq.${bishopricId}`) {
        const bishopric = id === `eq.${bishopricId}`;
        res.end(JSON.stringify([{
          id: bishopric ? bishopricId : councilId, meeting_type_id: councilTypeId, date: "2026-12-06", stage: councilStage, cancelled: false,
          meeting_types: { slug: bishopric ? "bishopric-meeting" : "ward-council", name: bishopric ? "Fixture Bishopric Meeting" : "Fixture Ward Council" },
        }]));
        return;
      }
      const cancelled = id === `eq.${cancelledId}`;
      const inactive = id === `eq.${programId}`;
      const editable = id === `eq.${editableId}`;
      res.end(JSON.stringify(cancelled || inactive || editable ? [{
        date: "2020-01-05", stage: editable ? "planning" : "archived", cancelled, cancellation_note: "snow", meeting_type_id: agendaTypeId,
        meeting_types: { slug: "sacrament-meeting", name: "Fixture Sacrament Meeting" },
      }] : []));
      return;
    }
    if (url.pathname === "/rest/v1/meeting_planned_elements" && url.searchParams.get("meeting_id") === `eq.${editableId}`) {
      res.end(JSON.stringify([
        ...(recognitions.length ? [{
          id: "fixture-ward-business", element_id: "fixture-ward-business-element", sort_order: -10,
          meeting_elements: { key: "ward_business", label: "Ward Business", resolution_kind: "none" },
        }] : []),
        { id: "fixture-visiting-authorities", element_id: "fixture-visiting", sort_order: -5, slot_count: null,
          meeting_elements: { key: "visiting_authorities", label: "Visiting authorities", resolution_kind: "free_text" } },
        { id: announcementBlockId, element_id: "fixture-announcement-element", sort_order: -3, slot_count: null,
          meeting_elements: { key: "announcements", label: "Announcements", resolution_kind: "none" } },
        { id: anotherAnnouncementBlockId, element_id: "fixture-announcement-element", sort_order: -2, slot_count: null,
          meeting_elements: { key: "announcements", label: "Closing announcements", resolution_kind: "none" } },
        { id: "fixture-sacrament-devotional", element_id: "fixture-sacrament-devotional-element", sort_order: -1, slot_count: null,
          meeting_elements: { key: "devotional", label: "Devotional", resolution_kind: "person_and_text" } },
        { id: "fixture-agenda-role", element_id: "fixture-role", sort_order: 0, slot_count: null,
          meeting_elements: { key: "opening_prayer", label: "Opening Prayer", resolution_kind: "person_role", repeatable: false, max_slots: null } },
        { id: "fixture-agenda-hymn", element_id: "fixture-hymn", sort_order: 10, slot_count: null,
          meeting_elements: { key: "opening_hymn", label: "Opening Hymn", resolution_kind: "music", repeatable: false, max_slots: null } },
      ]));
      return;
    }
    if (url.pathname === "/rest/v1/admin_select_options") {
      res.end(JSON.stringify([]));
      return;
    }
    if (url.pathname === "/rest/v1/rpc/announce_calling_change") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const { p_plan_id, p_meeting_id } = JSON.parse(Buffer.concat(chunks).toString());
      const row = callingChanges.find(({ id }) => id === p_plan_id);
      assert.ok(row);
      assert.equal(p_meeting_id, editableId);
      row.announced_meeting_id = p_meeting_id;
      res.end(JSON.stringify(p_plan_id));
      return;
    }
    if (url.pathname === "/rest/v1/rpc/edit_ward_business_calling") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const edit = JSON.parse(Buffer.concat(chunks).toString());
      assert.equal(edit.p_meeting_id, editableId);
      assert.equal(edit.p_plan_id, wardCallingPlanId);
      assert.equal(edit.p_side, "new_calling");
      assert.equal(edit.p_action === "place" ? edit.p_person_id : edit.p_item_id,
        edit.p_action === "place" ? historyPersonId : wardCallingItemId);
      wardCallingPlaced = edit.p_action === "place";
      res.end("null");
      return;
    }
    if (url.pathname === "/rest/v1/rpc/save_ward_business_item_order") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const edit = JSON.parse(Buffer.concat(chunks).toString());
      assert.equal(edit.p_meeting_id, editableId);
      assert.equal(edit.p_type, "recognition");
      assert.deepEqual(edit.p_expected, recognitions.map(({ id }) => id));
      recognitions = edit.p_order.map((id) => recognitions.find((item) => item.id === id));
      res.end("null");
      return;
    }
    if (url.pathname === "/rest/v1/sacrament_rabnm" && url.searchParams.get("meeting_id") === `eq.${editableId}`) {
      const rows = [...recognitions];
      if (wardCallingPlaced) rows.push({
        id: wardCallingItemId, type: "new_calling", calling_planning_id: wardCallingPlanId,
        callings: { name: "Fixture Ward Business calling" },
        sacrament_rabnm_people: [{ people: { id: historyPersonId, name: "Fixture history speaker" } }],
      });
      if (rabnmPlan?.announced_meeting_id === editableId) rows.push({
        ...rabnmPlan, rabnm_planning_id: rabnmPlan.id,
      });
      res.end(JSON.stringify(rows));
      return;
    }
    if (url.pathname === "/rest/v1/calling_planning") {
      if (url.searchParams.get("or")?.includes(editableId)) {
        res.end(JSON.stringify([{
          id: wardCallingPlanId, candidate_person_ids: [historyPersonId], release_person_id: null,
          callings: { name: "Fixture Ward Business calling" },
          announced_meeting_id: wardCallingPlaced ? editableId : null,
        }]));
        return;
      }
      const rowId = url.searchParams.get("id");
      const callingFilter = url.searchParams.get("calling_id");
      const visibleRows = callingChanges.filter(({ id, calling_id }) =>
        (!rowId || rowId === `eq.${id}` || rowId === `in.(${id})`) && (!callingFilter || callingFilter === `eq.${calling_id}`));
      if (req.method === "DELETE") {
        for (const row of visibleRows) callingChanges.splice(callingChanges.indexOf(row), 1);
        res.writeHead(204).end();
        return;
      }
      if (req.method === "PATCH" || req.method === "POST") {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const payload = JSON.parse(Buffer.concat(chunks).toString());
        if (req.method === "PATCH") {
          callingPatches.push(payload);
          visibleRows.forEach((row) => Object.assign(row, payload));
        } else {
          callingChanges.push({
            id: crypto.randomUUID(), calling_status: "discussing", candidate_person_ids: [],
            notes: null, date_set_apart: null, announced_meeting_id: null, created_at: "2026-12-06T00:00:00Z",
            callings: { name: roster.find(({ id }) => id === payload.calling_id)?.name, title_prefix: null },
            ...payload,
          });
        }
        res.writeHead(204).end();
        return;
      }
      res.end(JSON.stringify(visibleRows));
      return;
    }
    if (url.pathname === "/rest/v1/callings" && url.searchParams.get("select") === "current_holder_id") {
      res.end(JSON.stringify(roster.filter(({ id }) => url.searchParams.get("id") === `eq.${id}`)));
      return;
    }
    if (url.pathname === "/rest/v1/callings" &&
        (req.method === "POST" || url.searchParams.get("select")?.includes("people:current_holder_id(name)"))) {
      if (req.method === "POST") {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        roster.push({ ...JSON.parse(Buffer.concat(chunks).toString()), id: crypto.randomUUID(), active: true, people: null });
        res.writeHead(201).end();
        return;
      }
      const id = url.searchParams.get("id");
      res.end(JSON.stringify(id ? roster.filter((calling) => id === `eq.${calling.id}`) : roster));
      return;
    }
    if (url.pathname === "/rest/v1/callings" && (url.searchParams.has("active") || url.searchParams.has("current_holder_id"))) {
      res.end(JSON.stringify([{ id: reminderCallingId, name: "Fixture calling" }]));
      return;
    }
    if (url.pathname === "/rest/v1/reminders") {
      const id = url.searchParams.get("id");
      if (req.method === "GET") {
        if (id === `eq.${privateReminderId}`) {
          res.end(JSON.stringify([{ id: privateReminderId, scope: "personal", person_id: "another-person", title: "Private reminder" }]));
          return;
        }
        const scope = url.searchParams.get("scope");
        const matches = reminder && (!scope || `eq.${reminder.scope}` === scope);
        res.end(JSON.stringify(matches ? [reminder] : []));
        return;
      }
      if (req.method === "PATCH" && (id !== `eq.${reminderId}` || !reminder)) {
        res.writeHead(403).end("{}");
        return;
      }
      if (req.method === "PATCH" && url.searchParams.has("revision") && url.searchParams.get("revision") !== `eq.${reminder.revision}`) {
        res.end("[]");
        return;
      }
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      reminderWrites += 1;
      reminder = { ...reminder, ...JSON.parse(Buffer.concat(chunks).toString()), id: reminderId, revision: crypto.randomUUID() };
      res.end(JSON.stringify([{ id: reminderId }]));
      return;
    }
    if (url.pathname === "/rest/v1/rpc/save_rotation_grid" || url.pathname === "/rest/v1/rpc/reorder_rotation_members") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString());
      if (url.pathname.endsWith("save_rotation_grid")) gridWrites.push(body);
      else rotationOrderWrites.push(body);
      res.end("0");
      return;
    }
    if (canManageRotations && url.pathname === "/rest/v1/rotations") {
      res.end(JSON.stringify([{
        id: prayerRotationId, element_key: "opening_prayer", meeting_type_id: councilTypeId,
        next_index: 0, eligibility_source: "manual", meeting_types: { name: "Ward Council" },
        rotation_members: [{ id: prayerMemberId, calling_id: rotationCallingId, sort_order: 0,
          callings: { ...prayerCalling, people: { name: "Fixture prayer assignee" } } }],
      }]));
      return;
    }
    if (failMeetingMembership && url.pathname === "/rest/v1/meeting_type_members" && url.searchParams.has("callings.current_holder_id")) {
      res.writeHead(500).end(JSON.stringify({ code: "XX000", message: "Fixture meeting membership failure" }));
      return;
    }
    if (canManageRotations && url.pathname === "/rest/v1/meeting_type_members" && url.searchParams.has("callings.active")) {
      res.end(JSON.stringify([{ callings: prayerCalling }]));
      return;
    }
    if (canManageRotations && url.pathname === "/rest/v1/bishopric_assignments") {
      res.end(JSON.stringify([{ meeting_id: councilId, role: "opening_prayer", assigned_to_id: historyPersonId }]));
      return;
    }
    if (url.pathname === "/rest/v1/rotations" || url.pathname === "/rest/v1/callings") {
      res.end("[]");
      return;
    }
    if (url.pathname === "/rest/v1/bishopric_assignments" && url.searchParams.get("select") === "role,people(id,name)") {
      res.end(JSON.stringify([{ role: "opening_prayer", people: { id: historyPersonId, name: "Fixture prayer assignee" } }]));
      return;
    }
    if (url.pathname === "/rest/v1/bishopric_assignments" && url.searchParams.get("select") === "role,assigned_to_id,people:assigned_to_id(name)") {
      res.end(JSON.stringify([{ role: "opening_prayer", assigned_to_id: historyPersonId, people: { name: "Fixture prayer assignee" } }]));
      return;
    }
    if (url.pathname === "/rest/v1/meeting_type_members" && url.searchParams.has("callings.active")) {
      res.end(JSON.stringify([{ callings: { current_holder_id: historyPersonId } }]));
      return;
    }
    if (url.pathname === "/rest/v1/sacrament_visiting_authorities" && url.searchParams.get("meeting_id") === `eq.${editableId}`) {
      res.end(JSON.stringify(visitingRows));
      return;
    }
    if (url.pathname === "/rest/v1/sacrament_planning" && req.method === "POST" && url.searchParams.has("on_conflict")) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const values = JSON.parse(Buffer.concat(chunks).toString());
      assert.equal(values.meeting_id, editableId);
      assert.equal(typeof values.ready_for_public, "boolean");
      meetingPublished = values.ready_for_public;
      res.writeHead(204).end();
      return;
    }
    if (url.pathname === "/rest/v1/sacrament_planning" && url.searchParams.get("meeting_id") === `eq.${editableId}`) {
      res.end(JSON.stringify([{ special_format: meetingFormat, ready_for_public: meetingPublished }]));
      return;
    }
    if (url.pathname === "/rest/v1/rpc/apply_sacrament_meeting_format" || url.pathname === "/rest/v1/rpc/change_sacrament_visitor") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString());
      if (url.pathname.endsWith("apply_sacrament_meeting_format")) {
        formatWrites.push(body);
        meetingFormat = body.p_format;
      } else {
        visitorWrites.push(body);
        if (body.p_action === "add") visitingRows.push({ id: crypto.randomUUID(), person_id: body.p_person_id, guest_name: body.p_guest_name });
        if (body.p_action === "remove") visitingRows.splice(visitingRows.findIndex(({ id }) => id === body.p_visitor_id), 1);
      }
      res.end("null");
      return;
    }
    if (url.pathname === "/rest/v1/meeting_templates" && url.searchParams.get("meeting_type_id") === `eq.${councilTypeId}`) {
      res.end(JSON.stringify([
        { id: "council-prayer", meeting_elements: { key: "opening_prayer", label: "Council opening prayer", resolution_kind: "person_role" } },
        { id: "council-devotional", meeting_elements: { key: "devotional", label: "Devotional", resolution_kind: "free_text" } },
      ]));
      return;
    }
    if (url.pathname === "/rest/v1/meeting_element_notes" && url.searchParams.get("meeting_id") === `eq.${editableId}`) {
      res.end(JSON.stringify([{ element_key: "devotional", person: { id: historyPersonId, name: "Fixture prayer assignee" }, text_value: sacramentDevotional }]));
      return;
    }
    if (url.pathname === "/rest/v1/sacrament_assignments" && url.searchParams.get("meeting_id") === `eq.${editableId}`) {
      res.end(JSON.stringify(sacramentPrayerAssignment ? [{ role: "opening_prayer", assigned_to_id: sacramentPrayerAssignment, guest_name: null }] : []));
      return;
    }
    if (url.pathname === "/rest/v1/rpc/save_sacrament_agenda_roles") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const { p_meeting_id, p_changes } = JSON.parse(Buffer.concat(chunks).toString());
      assert.equal(p_meeting_id, editableId);
      assert.deepEqual(p_changes, [{
        role: "opening_prayer", expected_person_id: sacramentPrayerAssignment, expected_guest_name: null,
        assigned_to_id: historyPersonId, guest_name: null,
      }]);
      sacramentPrayerAssignment = p_changes[0].assigned_to_id;
      res.end("null");
      return;
    }
    if (url.pathname === "/rest/v1/rpc/patch_sacrament_agenda_notes") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const { p_meeting_id, p_changes } = JSON.parse(Buffer.concat(chunks).toString());
      assert.equal(p_meeting_id, editableId);
      assert.equal(p_changes.length, 1);
      const [change] = p_changes;
      assert.equal(change.element_key, "devotional");
      assert.equal(change.expected_text_value, sacramentDevotional);
      if (competingDevotionalSave !== null) {
        sacramentDevotional = competingDevotionalSave;
        competingDevotionalSave = null;
        res.writeHead(409).end(JSON.stringify({
          code: "40001", message: "An agenda note changed. Reload the agenda before saving.",
        }));
        return;
      }
      sacramentDevotional = p_changes[0].text_value;
      res.end("null");
      return;
    }
    if (url.pathname === "/rest/v1/meeting_element_notes" && url.searchParams.get("meeting_id") === `eq.${councilId}`) {
      res.end(JSON.stringify([{ element_key: "devotional", person_id: null, text_value: councilAgendaNote }]));
      return;
    }
    if (url.pathname === "/rest/v1/rpc/save_collaborative_agenda_field") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const input = JSON.parse(Buffer.concat(chunks).toString());
      assert.equal(input.p_meeting_id, councilId);
      assert.equal(input.p_key, "devotional");
      assert.equal(input.p_expected_text, councilAgendaNote);
      councilAgendaNote = input.p_text;
      res.end("null");
      return;
    }
    if ([
      "/rest/v1/meeting_planned_elements", "/rest/v1/meeting_templates",
      "/rest/v1/meeting_element_notes", "/rest/v1/sacrament_visiting_authorities",
    ].includes(url.pathname)) {
      res.end("[]");
      return;
    }
    if (url.pathname === "/rest/v1/sacrament_program_items" && url.searchParams.get("meeting_id") === `eq.${editableId}`) {
      res.end(JSON.stringify([
        { id: "fixture-slot", item_key: "speaker_1", sort_order: 0 },
        { id: "fixture-music-slot", item_key: "musical_number_1", sort_order: 10 },
        { id: "fixture-hymn-slot", item_key: "intermediate_hymn_1", sort_order: 20 },
      ]));
      return;
    }
    if (url.pathname === "/rest/v1/meeting_types" && url.searchParams.get("select") === "id,name,slug") {
      res.end(JSON.stringify([{ id: agendaTypeId, slug: "sacrament-meeting", name: "Fixture Sacrament Meeting" }]));
      return;
    }
    if (url.pathname === "/rest/v1/meeting_element_types") {
      res.end(JSON.stringify([{ meeting_elements: agendaElement }]));
      return;
    }
    if (url.pathname === "/rest/v1/rpc/edit_meeting_template") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString());
      agendaEdits.push(body);
      res.end("null");
      return;
    }
    if (url.pathname === "/rest/v1/meeting_types" && url.searchParams.get("select") === "id,slug,name") {
      res.end(JSON.stringify([{ id: councilTypeId, slug: "ward-council", name: "Fixture Ward Council" }]));
      return;
    }
    if (url.pathname === "/rest/v1/meeting_types" && url.searchParams.get("id") === `eq.${councilTypeId}`) {
      res.end(JSON.stringify([{ slug: "ward-council" }]));
      return;
    }
    if (url.pathname === "/rest/v1/meeting_types" && url.searchParams.get("select") === "id,slug") {
      res.end(JSON.stringify([{ id: councilTypeId, slug: "ward-council" }]));
      return;
    }
    if (url.pathname === "/rest/v1/meeting_types" && url.searchParams.get("slug") === "eq.ward-council") {
      const type = { id: councilTypeId };
      res.end(JSON.stringify(req.headers.accept?.includes("vnd.pgrst.object") ? type : [type]));
      return;
    }
    if (url.pathname === "/rest/v1/meeting_types" && (url.searchParams.get("slug") === "in.(ward-council)" || url.searchParams.get("select") === "slug,name")) {
      res.end(JSON.stringify([{ slug: "ward-council", name: "Fixture Ward Council" }]));
      return;
    }
    if (url.pathname === "/rest/v1/rpc/edit_collaborative_agenda") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      agendaStructureEdits.push(JSON.parse(Buffer.concat(chunks).toString()));
      res.end("null");
      return;
    }
    if (url.pathname === "/rest/v1/agenda_items") {
      if (url.searchParams.get("select") === "id,title,meetings!inner(date)") {
        res.end(JSON.stringify([{ id: priorAgendaId, title: "Fixture earlier agenda", meetings: { date: "2026-11-29" } }]));
        return;
      }
      if (url.searchParams.get("meeting_id") === "is.null") {
        if (req.method === "PATCH" && !agendaAssignments.length) {
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          agendaAssignments.push(JSON.parse(Buffer.concat(chunks).toString()));
          res.end(JSON.stringify([{ id: unassignedId }]));
          return;
        }
        res.end(JSON.stringify(agendaAssignments.length ? [] : [{ id: unassignedId, title: "Fixture unassigned item" }]));
        return;
      }
      if (req.method === "POST") {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        submittedItems.push(JSON.parse(Buffer.concat(chunks).toString()));
        res.writeHead(201).end();
        return;
      }
      if (url.searchParams.get("select") === "sort_order") {
        res.end(JSON.stringify([{ sort_order: 20 }]));
        return;
      }
      res.end(JSON.stringify([{ id: "fixture-agenda-item", title: "Fixture council agenda", body: "Plan the next service project.", status: "published", notes: "Fixture discussion notes" }]));
      return;
    }
    if (url.pathname === "/rest/v1/bishopric_minutes") {
      res.end(JSON.stringify([{ notes: "Fixture bishopric minutes", next_meeting_date: null }]));
      return;
    }
    if (url.pathname === "/rest/v1/meeting_action_items") {
      if (req.method === "POST") {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        newBishopricActions.push(JSON.parse(Buffer.concat(chunks).toString()));
        res.writeHead(201).end();
        return;
      }
      res.end(JSON.stringify([{ id: "fixture-action", description: "Confirm the room setup", due_date: null, completed: false }]));
      return;
    }
    if (url.pathname === "/rest/v1/council_notes") {
      if (url.searchParams.get("meeting_id") === `eq.${priorAgendaId}`) {
        res.end(JSON.stringify([{ text: "Fixture prior council minutes" }]));
        return;
      }
      res.end(JSON.stringify([{ notes: "Fixture council notes", next_meeting_date: "2026-12-13" }]));
      return;
    }
    if (url.pathname === "/rest/v1/hymnal_songs" && url.searchParams.get("select") === "songbook,number,title") {
      res.end(JSON.stringify([{ songbook: "childrens_songbook", number: "20", title: "Fixture children’s hymn" }]));
      return;
    }
    if (url.pathname === "/rest/v1/sacrament_music") {
      if (failProgramMusic && req.method === "GET") {
        res.writeHead(500).end(JSON.stringify({ code: "XX000", message: "Fixture program music failure" }));
        return;
      }
      if (req.method === "POST") {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        pastedMusic.push(...JSON.parse(Buffer.concat(chunks).toString()));
        res.writeHead(201).end();
        return;
      }
      res.end(JSON.stringify([{ id: "fixture-hymn", type: "opening_hymn", piece_name: "Fixture Opening Hymn" }]));
      return;
    }
    if (includeArchivedHistory && url.pathname === "/rest/v1/sacrament_speakers_adults" && url.searchParams.has("confirmed")) {
      res.end(JSON.stringify([{ meeting_id: programId, speaker_id: historyPersonId, confirmed: true, topic: "Fixture archived assignment" }]));
      return;
    }
    if (url.pathname.startsWith("/rest/v1/sacrament_") || url.pathname === "/rest/v1/hymnal_songs" ||
        url.pathname === "/rest/v1/rpc/get_public_people_names") {
      res.end("[]");
      return;
    }
    if (url.pathname === "/rest/v1/rpc/get_meeting_special_format") {
      res.end(JSON.stringify("standard"));
      return;
    }
    if (url.pathname === "/auth/v1/user") {
      res.end(JSON.stringify({ id: "9ac06f74-5280-42a8-8fdb-aac325bbbc19", aud: "authenticated" }));
      return;
    }
    if (url.pathname === "/rest/v1/rpc/calling_feature_checklist_catalog") {
      res.end(JSON.stringify([
        { key: "verify_logins", label: "Verify logins", category: "Tools", sort_order: 1 },
        { key: "calling_planning", label: "Calling planning", category: "Tools", sort_order: 2 },
      ]));
      return;
    }
    if (url.pathname === "/rest/v1/calling_features") {
      const selectedCalling = url.searchParams.get("calling_id");
      const selectedFeature = url.searchParams.get("feature_key");
      res.end(JSON.stringify([...callingGrants.values()].filter(({ calling_id, feature_key }) =>
        (!selectedCalling || selectedCalling === `eq.${calling_id}`) &&
        (!selectedFeature || selectedFeature === `eq.${feature_key}`))));
      return;
    }
    if (url.pathname === "/rest/v1/rpc/save_calling_feature_changes") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const { p_changes } = JSON.parse(Buffer.concat(chunks).toString());
      callingGrantWrites.push(p_changes);
      for (const { calling_id, feature_key, enabled } of p_changes) {
        const id = `${calling_id}::${feature_key}`;
        if (enabled) callingGrants.set(id, { calling_id, feature_key });
        else callingGrants.delete(id);
      }
      res.end("null");
      return;
    }
    if (["/rest/v1/rpc/verify_person_login", "/rest/v1/rpc/save_person_calling_changes", "/rest/v1/rpc/merge_people",
      "/rest/v1/rpc/list_people_references"].includes(url.pathname)) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString());
      if (url.pathname.endsWith("list_people_references")) {
        res.end(JSON.stringify(body.target_id === duplicatePersonId
          ? [{ table_name: "callings", column_name: "current_holder_id", row_count: 1 }] : []));
        return;
      }
      peopleAdminWrites.push(body);
      if (url.pathname.endsWith("verify_person_login")) adminPeople[0].profile_id = body.p_profile_id;
      if (url.pathname.endsWith("merge_people")) adminPeople.splice(adminPeople.findIndex(({ id }) => id === body.remove_id), 1);
      res.end("null");
      return;
    }
    if (url.pathname === "/rest/v1/profiles" && url.searchParams.get("select")?.includes("display_name") &&
        url.searchParams.get("select")?.includes("email")) {
      res.end(JSON.stringify(adminPeople[0].profile_id ? [] : [
        { id: pendingLoginId, email: "verify-fixture@example.test", display_name: "Fixture pending login" },
      ]));
      return;
    }
    if (url.pathname === "/rest/v1/profiles") {
      res.end(JSON.stringify([{ display_name: "Fixture Member" }]));
      return;
    }
    if (url.pathname === "/rest/v1/meeting_types" && url.searchParams.get("slug") === "eq.sacrament-meeting") {
      res.end(JSON.stringify([{ id: "fixture-history-type" }]));
      return;
    }
    if (url.pathname === "/rest/v1/speaker_prayer_history_import" || url.pathname === "/rest/v1/speaker_prayer_due_list") {
      const imports = url.pathname.endsWith("_import");
      if (req.method === "POST") {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const row = JSON.parse(Buffer.concat(chunks).toString());
        if (imports) historyRow = { ...row, id: historyEntryId };
        else dueFlag = row;
        res.writeHead(201).end();
        return;
      }
      if (req.method === "DELETE") {
        if (imports) historyRow = null;
        else dueFlag = null;
        res.writeHead(204).end();
        return;
      }
      const row = imports ? historyRow : dueFlag;
      res.end(JSON.stringify(row ? [row] : []));
      return;
    }
    if (url.pathname === "/rest/v1/people") {
      if (peopleAdminGrants.length) {
        const select = url.searchParams.get("select");
        const id = url.searchParams.get("id");
        if (req.method === "PATCH" || req.method === "DELETE") {
          const person = adminPeople.find(({ id: personId }) => id === `eq.${personId}`);
          if (!person?.archived_at || url.searchParams.get("archived_at") !== "not.is.null") {
            res.end("[]");
            return;
          }
          if (req.method === "PATCH") person.archived_at = null;
          else adminPeople.splice(adminPeople.indexOf(person), 1);
          res.end(JSON.stringify([{ id: person.id }]));
          return;
        }
        if (select?.includes("profiles:profile_id(email,created_at)")) {
          res.end(JSON.stringify(adminPeople.flatMap((person) => person.profile_id
            ? [{ ...person, profiles: { email: "verify-fixture@example.test", created_at: "2026-12-05T00:00:00Z" } }] : [])));
          return;
        }
        if (select === "profile_id" || select === "id,name" || select?.includes("archived_at")) {
          const rows = adminPeople.filter((person) => (!id || id === `eq.${person.id}`) &&
            (url.searchParams.get("archived_at") !== "not.is.null" || person.archived_at) &&
            (url.searchParams.get("archived_at") !== "is.null" || !person.archived_at));
          res.end(JSON.stringify(rows));
          return;
        }
      }
      if (url.searchParams.get("select") === "id,name,profiles:profile_id(email)") {
        res.end(JSON.stringify([{ id: historyPersonId, name: "Fixture prayer assignee", profiles: { email: "prayer@example.test" } }]));
        return;
      }
      if (["id,name,age_group", "id,speaking_note,praying_note"].includes(url.searchParams.get("select"))) {
        res.end(JSON.stringify([{ id: historyPersonId, name: "Fixture history speaker", age_group: "adult", speaking_note: "Fixture note" }]));
        return;
      }
      if (canManageRabnm && url.searchParams.get("select") === "id,name" && url.searchParams.get("active") === "eq.true") {
        res.end(JSON.stringify([{ id: historyPersonId, name: "Fixture history speaker" }]));
        return;
      }
      const featureKeys = [canPlan ? "sacrament_planning" : null, canConduct ? "sacrament_conducting" : null, canManageSchedule ? "meeting_schedule" : null, canManageCancellations ? "meeting_cancellations" : null, canAddAnnouncement ? "announcement_adding" : null, canManageAnnouncements ? "announcement_management" : null, canAdminAnnouncements ? "table_admin_announcements" : null, canEnterMusic ? "sacrament_music" : null, canSeeHistory ? "speaker_prayer_history" : null, canSendMeetingReminders ? "meeting_reminder_email" : null, canManageCallings ? "callings_roster" : null, ...peopleAdminGrants, canManageRotations ? "rotations" : null, canPlanCallings ? "calling_planning" : null, canManageRabnm ? "sacrament_rabnm" : null, canAdminTemplates ? "meeting_templates_admin" : null, canTeachDeacons ? "teaching_schedule_deacons" : null, canManageWardEvents ? "ward_event_planning" : null, canManageYouthActivities ? "youth_activity_planning" : null, canEditCouncilAgenda ? "ward_council_agenda_items" : null, councilFeature].filter(Boolean);
      res.end(JSON.stringify([{ id: "fixture-person", name: "Fixture Member",
        callings: [{ active: true, calling_features: featureKeys.map((feature_key) => ({ feature_key })) }],
      }]));
      return;
    }
    if (url.pathname === "/rest/v1/youth_activity_rotations") {
      res.end(JSON.stringify([{ id: youthRotationId, key: "combined_ym", youth_activity_rotation_months: rotationMonths }]));
      return;
    }
    if (url.pathname === "/rest/v1/youth_activity_rotation_months" || url.pathname === "/rest/v1/youth_weekly_activity_types") {
      if (req.method === "POST") {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const payload = JSON.parse(Buffer.concat(chunks).toString());
        if (url.pathname.endsWith("_months")) rotationMonths = payload;
        else weeklyTypes = payload;
        res.writeHead(201).end();
        return;
      }
      res.end(JSON.stringify(weeklyTypes));
      return;
    }
    if (["/rest/v1/youth_activity_schedule_rules", "/rest/v1/youth_activity_cancellations"].includes(url.pathname)) {
      const rule = url.pathname.endsWith("_rules");
      if (req.method === "POST") {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const payload = JSON.parse(Buffer.concat(chunks).toString());
        if (rule) youthRule = { id: youthRuleId, active: true, ...payload };
        else youthCancellation = { id: youthCancellationId, ...payload };
        res.writeHead(201).end();
        return;
      }
      if (req.method === "DELETE") {
        if (rule) youthRule = undefined;
        else youthCancellation = undefined;
        res.writeHead(204).end();
        return;
      }
      const row = rule ? youthRule : youthCancellation;
      res.end(JSON.stringify(row ? [row] : []));
      return;
    }
    if (url.pathname === "/rest/v1/rpc/insert_missing_youth_activities") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const { p_rows: rows } = JSON.parse(Buffer.concat(chunks).toString());
      res.end(JSON.stringify(rows.length));
      return;
    }
    if (url.pathname === "/rest/v1/rpc/save_youth_activity_batch") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const payload = JSON.parse(Buffer.concat(chunks).toString());
      youthActivityWrites.push(...payload.p_operations);
      res.end("null");
      return;
    }
    if (url.pathname === "/rest/v1/youth_activities") {
      if (req.method === "POST") {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const payload = JSON.parse(Buffer.concat(chunks).toString());
        if (!Array.isArray(payload)) youthActivityWrites.push(payload);
        res.writeHead(201).end();
        return;
      }
      if (classFixtureDate && url.searchParams.get("select") === "id,activity_date,group_name,title,location,development_category,planning_group,confirmed") {
        res.end(JSON.stringify([{ id: youthActivityId, activity_date: classFixtureDate, group_name: "Combined YM/YW",
          title: "Fixture class activity", location: null, development_category: null, planning_group: null, confirmed: false,
        }]));
        return;
      }
      if (url.searchParams.get("select")?.includes("advisor_lead")) {
        res.end(JSON.stringify([{ id: youthActivityId, activity_date: "2099-12-09", title: "Fixture combined outing",
          group_name: "Combined YM/YW", planned_group: null, status: "published", cancelled: false, confirmed: false,
        }]));
        return;
      }
      res.end(JSON.stringify([{ activity_date: "2026-12-09", title: "Fixture youth event", group_name: "Combined YM/YW" }]));
      return;
    }
    if (url.pathname === "/rest/v1/youth_class_teachers" || url.pathname === "/rest/v1/meeting_type_members" ||
        url.pathname === "/rest/v1/meeting_type_person_members") {
      res.end("[]");
      return;
    }
    if (url.pathname === "/auth/v1/logout" && req.method === "POST") {
      res.writeHead(204).end();
      return;
    }
    if (url.pathname === "/auth/v1/recover" && req.method === "POST") {
      res.end("{}");
      return;
    }
    if (url.pathname === "/auth/v1/verify" && req.method === "POST") {
      const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
      const user = { id: "9ac06f74-5280-42a8-8fdb-aac325bbbc19", aud: "authenticated" };
      const token = `${encode({ alg: "HS256" })}.${encode({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 })}.Zml4dHVyZQ`;
      res.end(JSON.stringify({ access_token: token, refresh_token: "fixture", expires_in: 3600, user }));
      return;
    }
    res.writeHead(404).end("{}");
  });
  upstream.listen(0, "127.0.0.1");
  await once(upstream, "listening");

  const previousAppUrl = process.env.APP_URL;
  process.env.APP_URL = "https://ward-fixture.example";
  const previousUrl = process.env.SUPABASE_URL;
  const previousCronSecret = process.env.CRON_SECRET;
  const previousServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.CRON_SECRET;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "fixture-service-key";
  const previousKey = process.env.SUPABASE_ANON_KEY;
  process.env.SUPABASE_URL = `http://127.0.0.1:${upstream.address().port}`;
  process.env.SUPABASE_ANON_KEY = "fixture-key";

  try {
    const { default: app } = await import("../dist/server/server.js");
    const response = await app.fetch(new Request("http://localhost/announcements/public"));
    const html = await response.text();

    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    assert.match(html, /<title>Announcements<\/title>/);
    assert.match(html, />Fixture Ward<\/a>/);
    assert.match(html, /<html[^>]*data-season="[^"]+"/);
    assert.match(html, /Fixture announcement/);
    assert.match(html, /Ongoing notice/);
    assert.doesNotMatch(html, /Expired notice/);
    assert.deepEqual(requests.map(({ method, url }) => [method, url.pathname]).sort(), [
      ["GET", "/rest/v1/announcements"],
      ["GET", "/rest/v1/ward_settings"],
    ]);
    const request = requests.find(({ url }) => url.pathname === "/rest/v1/announcements");
    assert.equal(request.url.searchParams.get("status"), "eq.published");
    assert.doesNotMatch(request.url.searchParams.get("select"), /submitted_by/);

    failAnnouncementRead = true;
    const failedAnnouncements = await app.fetch(new Request("http://localhost/announcements/public"));
    assert.equal(failedAnnouncements.status, 500);
    const failedAnnouncementsHtml = await failedAnnouncements.text();
    assert.match(failedAnnouncementsHtml, /role="alert"><p>Ward OS could not load this page\./);
    assert.match(failedAnnouncementsHtml, />Try again<\/button>/);
    failAnnouncementRead = false;

    const calendar = await app.fetch(new Request("http://localhost/calendar?y=2026&m=12"));
    assert.equal(calendar.status, 200);
    const calendarHtml = await calendar.text();
    assert.match(calendarHtml, /December 2026/);
    assert.match(calendarHtml, /Fixture ward event/);
    assert.match(calendarHtml, /href="\/events\?view=ward"/);
    assert.ok(calendarHtml.includes(`href="/meetings/${cancelledId}/public"`));
    const firstCalendar = await app.fetch(new Request("http://localhost/calendar?y=100&m=1"));
    assert.equal(firstCalendar.status, 200);
    const firstCalendarHtml = await firstCalendar.text();
    assert.doesNotMatch(firstCalendarHtml, /href="\/calendar\?y=99(?:&|&amp;)/);
    assert.match(firstCalendarHtml, /href="\/calendar\?y=100(?:&|&amp;)m=2"/);
    const lastCalendar = await app.fetch(new Request("http://localhost/calendar?y=9998&m=12"));
    assert.equal(lastCalendar.status, 200);
    const lastCalendarHtml = await lastCalendar.text();
    assert.doesNotMatch(lastCalendarHtml, /href="\/calendar\?y=9999(?:&|&amp;)/);
    assert.match(lastCalendarHtml, /href="\/calendar\?y=9998(?:&|&amp;)m=11"/);
    failCalendarMeetings = true;
    const failedCalendar = await app.fetch(new Request("http://localhost/calendar?y=2026&m=12"));
    assert.equal(failedCalendar.status, 500);
    assert.match(await failedCalendar.text(), />Try again<\/button>/);
    failCalendarMeetings = false;
    assert.doesNotMatch(calendarHtml, />Youth Activity</);
    const wardEvents = requests.find(({ url }) => url.pathname === "/rest/v1/ward_events");
    assert.deepEqual(wardEvents.url.searchParams.getAll("event_date"), ["gte.2026-11-29", "lte.2027-01-02"]);
    assert.ok(!requests.some(({ url }) => url.pathname === "/rest/v1/youth_activities"));

    const login = await app.fetch(new Request("http://localhost/login"));
    assert.equal(login.status, 200);
    assert.match(await login.text(), /autocomplete="current-password"/i);

    for (const [path, action] of [
      ["/auth/request-access", "Confirm password"],
      ["/auth/reset-password", "Send reset link"],
    ]) {
      const form = await app.fetch(new Request(`http://localhost${path}`));
      assert.equal(form.status, 200);
      assert.ok((await form.text()).includes(action));
    }

    for (const path of ["/auth/callback", "/auth/confirm?token_hash=fixture&type=invalid", "/auth/update-password"]) {
      const invalid = await app.fetch(new Request(`http://localhost${path}`));
      assert.ok(invalid.status >= 300 && invalid.status < 400);
      assert.equal(new URL(invalid.headers.get("Location"), "http://localhost").pathname, "/login");
      assert.equal(new URL(invalid.headers.get("Location"), "http://localhost").searchParams.get("error"), "invalid_link");
    }

    const confirmed = await app.fetch(new Request(
      "http://localhost/auth/confirm?token_hash=fixture&type=recovery",
    ));
    assert.equal(confirmed.status, 303);
    assert.equal(new URL(confirmed.headers.get("Location")).pathname, "/auth/update-password");
    assert.ok(confirmed.headers.getSetCookie().some((cookie) => /HttpOnly/i.test(cookie)));

    const cookie = confirmed.headers.getSetCookie().map((value) => value.split(";", 1)[0]).join("; ");
    const homeUrl = "http://localhost/";
    const publicHome = await (await app.fetch(new Request(homeUrl))).text();
    assert.match(publicHome, /href="\/announcements\/public"/);
    assert.doesNotMatch(publicHome, /href="\/ym-yw-lessons"|href="\/announcements"/);
    assert.doesNotMatch(publicHome, /href="\/submit\/agenda-item"/);
    const openMemberHome = () => app.fetch(new Request(homeUrl, { headers: { Cookie: cookie } }));
    const previousHomeGrants = peopleAdminGrants;
    peopleAdminGrants = ["sacrament_program_view"];
    failHomeProgram = true;
    const homeWithProgramOutage = await openMemberHome();
    assert.equal(homeWithProgramOutage.status, 200);
    const programOutageHtml = await homeWithProgramOutage.text();
    assert.match(programOutageHtml, /Could not check whether the program is available/);
    assert.match(programOutageHtml, />Try again<\/button>/);
    assert.match(programOutageHtml, /href="\/announcements\/public"/);
    failHomeProgram = false;
    peopleAdminGrants = previousHomeGrants;
    const beforeMemberHome = requests.length;
    const memberHome = await (await openMemberHome()).text();
    assert.equal(requests.slice(beforeMemberHome).filter(({ url }) => url.pathname === "/rest/v1/profiles").length, 1);
    assert.equal(requests.slice(beforeMemberHome).filter(({ url }) => url.pathname === "/rest/v1/people" && url.searchParams.has("profile_id")).length, 1);
    assert.match(memberHome, /href="\/ym-yw-lessons"/);
    assert.match(memberHome, /href="\/youth-activities\?readonly=1"/);
    assert.match(memberHome, /href="\/dashboard\?type=ward-council"/);
    assert.match(memberHome, /href="\/submit\/agenda-item"/);
    assert.doesNotMatch(memberHome, /href="\/announcements"/);
    const previousCouncilFeature = councilFeature;
    councilFeature = null;
    const sacramentOnlyHome = await (await openMemberHome()).text();
    assert.match(sacramentOnlyHome, /href="\/dashboard\?type=sacrament-meeting"/);
    assert.doesNotMatch(sacramentOnlyHome, /href="\/submit\/agenda-item"/);
    councilFeature = previousCouncilFeature;
    canManageAnnouncements = true;
    assert.match(await (await openMemberHome()).text(), /href="\/announcements"/);
    canManageAnnouncements = false;
    const privateCalendar = await app.fetch(new Request("http://localhost/calendar?y=2026&m=12", {
      headers: { Cookie: cookie },
    }));
    assert.equal(privateCalendar.status, 200);
    assert.equal(privateCalendar.headers.get("Cache-Control"), "private, no-store");
    assert.match(await privateCalendar.text(), /Fixture youth event/);
    failPersonalCalendar = true;
    const failedPrivateCalendar = await app.fetch(new Request("http://localhost/calendar?y=2026&m=12", { headers: { Cookie: cookie } }));
    assert.equal(failedPrivateCalendar.status, 500);
    assert.match(await failedPrivateCalendar.text(), />Try again<\/button>/);
    failPersonalCalendar = false;

    const publicAgain = await app.fetch(new Request("http://localhost/calendar?y=2026&m=12"));
    assert.doesNotMatch(await publicAgain.text(), /Fixture youth event/);

    const archivedProgramUrl = `http://localhost/meetings/${programId}/public`;
    const archived = await app.fetch(new Request(archivedProgramUrl));
    assert.equal(archived.status, 200);
    assert.match(await archived.text(), /isn’t available right now/);
    assert.ok(!requests.some(({ url }) => url.pathname === "/rest/v1/sacrament_music"));

    const cancelled = await app.fetch(new Request(`http://localhost/meetings/${cancelledId}/public`));
    assert.equal(cancelled.status, 200);
    assert.match(await cancelled.text(), /cancelled for snow/);
    assert.ok(!requests.some(({ url }) => url.pathname === "/rest/v1/sacrament_music"));

    const preview = await app.fetch(new Request(archivedProgramUrl, { headers: { Cookie: cookie } }));
    assert.match(preview.headers.get("Cache-Control") ?? "", /(?:^|,\s*)no-store(?:,|$)/i);
    assert.equal(preview.status, 200);
    assert.match(await preview.text(), /Fixture Sacrament Meeting/);
    const musicRequest = requests.find(({ url }) => url.pathname === "/rest/v1/sacrament_music");
    assert.equal(musicRequest?.url.searchParams.get("status"), "eq.published");

    failProgramMusic = true;
    const failedProgram = await app.fetch(new Request(archivedProgramUrl, { headers: { Cookie: cookie } }));
    assert.equal(failedProgram.status, 500);
    const failedProgramHtml = await failedProgram.text();
    assert.match(failedProgramHtml, /role="alert"><p>Could not load the Sacrament Meeting program\./);
    assert.match(failedProgramHtml, />Try again<\/button>/);
    failProgramMusic = false;
    const recoveredProgram = await app.fetch(new Request(archivedProgramUrl, { headers: { Cookie: cookie } }));
    assert.equal(recoveredProgram.status, 200);
    assert.match(await recoveredProgram.text(), /Fixture Opening Hymn/);

    const conductingUrl = `http://localhost/meetings/${programId}/conducting`;
    const anonymousConducting = await app.fetch(new Request(conductingUrl));
    assert.equal(new URL(anonymousConducting.headers.get("Location"), "http://localhost").pathname, "/login");

    const scriptReads = (rows) => rows.filter(({ url }) => url.pathname === "/rest/v1/meeting_planned_elements").length;
    const readsBefore = scriptReads(requests);
    const denied = await app.fetch(new Request(conductingUrl, { headers: { Cookie: cookie } }));
    assert.equal(new URL(denied.headers.get("Location"), "http://localhost").pathname, `/meetings/${programId}/public`);
    assert.equal(scriptReads(requests), readsBefore);

    canConduct = true;
    const conducting = await app.fetch(new Request(conductingUrl, { headers: { Cookie: cookie } }));
    assert.equal(conducting.status, 200);
    assert.equal(conducting.headers.get("Cache-Control"), "private, no-store");
    const conductingHtml = await conducting.text();
    assert.match(conductingHtml, /Welcome to the Sacrament Meeting for the Fixture Ward/);
    assert.match(conductingHtml, /Teaching Program/);
    assert.ok(scriptReads(requests) > readsBefore);

    const meetingUrl = `http://localhost/meetings/${editableId}`;
    const meetingEntry = await app.fetch(new Request(meetingUrl));
    assert.equal(new URL(meetingEntry.headers.get("Location"), meetingUrl).pathname, `/meetings/${editableId}/planning`);
    const planningUrl = `${meetingUrl}/planning`;
    const signedOutPlanning = await app.fetch(new Request(planningUrl));
    const planningLogin = new URL(signedOutPlanning.headers.get("Location"), planningUrl);
    assert.equal(planningLogin.pathname, "/login");
    assert.equal(planningLogin.searchParams.get("next"), `/meetings/${editableId}/planning`);
    const returnFromLogin = (next) => app.fetch(new Request(`http://localhost/login?next=${encodeURIComponent(next)}`, {
      headers: { Cookie: cookie },
    }));
    const destination = "/dashboard?past=1#meetings";
    const loginReturn = await returnFromLogin(destination);
    assert.equal(new URL(loginReturn.headers.get("Location"), planningUrl).href, `http://localhost${destination}`);
    for (const unsafe of ["https://example.test", "//example.test", "/%2fexample.test", "/\\example.test", "/login", "/auth/callback", "/api/cron/sweep-announcements"]) {
      const response = await returnFromLogin(unsafe);
      const location = new URL(response.headers.get("Location"), planningUrl);
      if (location.href === "http://localhost/login") {
        const normalized = await app.fetch(new Request(location, { headers: { Cookie: cookie } }));
        assert.equal(new URL(normalized.headers.get("Location"), planningUrl).href, "http://localhost/");
      } else {
        assert.equal(location.href, "http://localhost/");
      }
    }
    const planning = await app.fetch(new Request(planningUrl, { headers: { Cookie: cookie } }));
    assert.equal(planning.status, 200);
    const planningHtml = await planning.text();
    assert.match(planningHtml, /Speaker 1/);
    assert.match(planningHtml, /Musical Number 1/);
    assert.match(planningHtml, /Hymn number/);
    assert.match(planningHtml, /Add item/);
    assert.match(planningHtml, /Opening Prayer/);
    assert.match(planningHtml, /name="role::opening_prayer"/);
    assert.match(planningHtml, /Opening Hymn/);
    canPlan = false;
    const deniedPlanning = await app.fetch(new Request(planningUrl, { headers: { Cookie: cookie } }));
    assert.equal(new URL(deniedPlanning.headers.get("Location"), planningUrl).pathname, `/meetings/${editableId}/conducting`);
    canPlan = true;
    const invalidPlanning = await app.fetch(new Request("http://localhost/meetings/not-an-id/planning", { headers: { Cookie: cookie } }));
    assert.equal(invalidPlanning.status, 404);

    const archivedPlanning = await app.fetch(new Request(`http://localhost/meetings/${programId}/planning`, { headers: { Cookie: cookie } }));
    assert.equal(archivedPlanning.status, 200);
    const archivedHtml = await archivedPlanning.text();
    assert.match(archivedHtml, /Archived meeting/);
    assert.doesNotMatch(archivedHtml, /name="ready_for_public"/);

    const councilUrl = `http://localhost/meetings/${councilId}`;
    const councilPlanning = await app.fetch(new Request(`${councilUrl}/planning`, { headers: { Cookie: cookie } }));
    assert.equal(new URL(councilPlanning.headers.get("Location"), councilUrl).pathname, `/meetings/${councilId}/archived`);
    const councilView = await app.fetch(new Request(`${councilUrl}/archived`, { headers: { Cookie: cookie } }));
    const councilHtml = await councilView.text();
    assert.match(councilHtml, /Fixture council agenda/);
    assert.doesNotMatch(councilHtml, /Fixture council notes|Fixture discussion notes|Fixture prior council minutes/);
    assert.ok(!requests.some(({ url }) => url.pathname === "/rest/v1/council_notes"));

    const dashboardUrl = "http://localhost/dashboard";
    const signedOutDashboard = await app.fetch(new Request(dashboardUrl));
    assert.match(await signedOutDashboard.text(), /Sign in to see meetings/);
    const openDashboard = (suffix = "") => app.fetch(new Request(dashboardUrl + suffix, { headers: { Cookie: cookie } }));
    failMeetingMembership = true;
    const failedDashboard = await openDashboard();
    assert.equal(failedDashboard.status, 500);
    assert.match(await failedDashboard.text(), />Try again<\/button>/);
    failMeetingMembership = false;
    const dashboardHtml = await (await openDashboard()).text();
    assert.match(dashboardHtml, /Fixture Ward Council/);
    assert.match(dashboardHtml, new RegExp(`/meetings/${councilId}/archived`));
    assert.doesNotMatch(dashboardHtml, /Fixture Bishopric Meeting|Cancel meeting/);
    assert.ok(requests.some(({ url }) => url.searchParams.has("date") && url.searchParams.get("meeting_types.slug")?.includes("ward-council")));

    const beforePastDashboard = requests.length;
    assert.match(await (await openDashboard("?past=1")).text(), /No activity/);
    assert.ok(requests.slice(beforePastDashboard).every(({ url, method }) => method === "GET" ||
      (method === "POST" && url.pathname === "/rest/v1/rpc/meetings_with_real_activity")));

    const manifest = await readFile(new URL("../dist/server/server.js", import.meta.url), "utf8");
    const [, dashboardMutationId] = manifest.match(/"([a-f0-9]+)": \{\s*functionName: "updateDashboardMeeting_createServerFn_handler"/);
    const cancelCouncil = () => app.fetch(new Request(`http://localhost/_serverFn/${dashboardMutationId}`, {
      method: "POST",
      headers: { Cookie: cookie, "x-tsr-serverFn": "true", Origin: "http://localhost", "Content-Type": "application/json" },
      body: JSON.stringify(toJSON({ data: { id: councilId, action: "cancel", reason: "  Weather  " } })),
    }));
    assert.match(await (await cancelCouncil()).text(), /manage this meeting/);
    assert.equal(meetingUpdates.length, 0);
    councilFeature = "ward_council_planning";
    assert.match(await (await openDashboard()).text(), /Cancel meeting/);
    assert.doesNotMatch(await (await openDashboard("?readonly=1")).text(), /Cancel meeting/);
    assert.equal((await cancelCouncil()).status, 200);
    assert.deepEqual(meetingUpdates, [{ cancelled: true, cancellation_note: "Weather" }]);
    councilStage = "archived";
    assert.match(await (await cancelCouncil()).text(), /has been archived/);
    assert.equal(meetingUpdates.length, 1);
    councilStage = "planning";
    councilFeature = "ward_council_viewing";

    const rpc = (name, body, signedIn = true) => {
      const [, id] = manifest.match(new RegExp(`"([a-f0-9]+)": \\{\\s*functionName: "${name}_createServerFn_handler"`));
      const headers = { ...(signedIn ? { Cookie: cookie } : {}), "x-tsr-serverFn": "true", Origin: "http://localhost" };
      if (!(body instanceof FormData)) headers["Content-Type"] = "application/json";
      return app.fetch(new Request(`http://localhost/_serverFn/${id}`, {
        method: "POST", headers, body: body instanceof FormData ? body : JSON.stringify(toJSON({ data: body })),
      }));
    };
    const openFeedbackPage = (signedIn) => app.fetch(new Request("http://localhost/announcements/public", {
      headers: signedIn ? { Cookie: cookie } : {},
    }));
    assert.match(await (await openFeedbackPage(true)).text(), /Send feedback/);
    assert.doesNotMatch(await (await openFeedbackPage(false)).text(), /Send feedback/);
    const feedbackForm = (imageType) => {
      const form = new FormData();
      form.set("type", "bug");
      form.set("body", "  Fixture report  ");
      form.set("page_path", "/announcements/public");
      form.set("submitted_by_name", "Impersonated user");
      if (imageType) form.set("image", new File([new Uint8Array([137, 80, 78, 71])], "fixture.png", { type: imageType }));
      return form;
    };
    assert.match(await (await rpc("submitFeedback", feedbackForm(), false)).text(), /Sign in to send feedback/);
    assert.match(await (await rpc("submitFeedback", feedbackForm("image/svg+xml"))).text(), /Choose a PNG/);
    assert.equal(feedbackReports.length, 0);
    assert.equal(feedbackImages.size, 0);
    assert.match(await (await rpc("submitFeedback", feedbackForm("image/png"))).text(), /success/);
    const [feedbackFile] = feedbackImages;
    assert.equal(feedbackReports[0].body, "Fixture report");
    assert.equal(feedbackReports[0].page_path, "/announcements/public");
    assert.notEqual(feedbackReports[0].submitted_by_name, "Impersonated user");
    assert.equal(feedbackReports[0].image_url,
      `${process.env.SUPABASE_URL}/storage/v1/object/public/feedback-images/${feedbackFile}`);
    failFeedbackInsert = true;
    assert.match(await (await rpc("submitFeedback", feedbackForm("image/png"))).text(), /Could not send feedback/);
    assert.deepEqual([...feedbackImages], [feedbackFile]);
    failFeedbackInsert = false;

    const publication = new FormData();
    publication.set("meeting_id", editableId);
    publication.set("ready_for_public", "on");
    assert.match(await (await rpc("saveMeetingPublication", publication)).text(), /success/);
    const publishedPlanning = await app.fetch(new Request(planningUrl, { headers: { Cookie: cookie } }));
    assert.match(await publishedPlanning.text(), /<input[^>]*type="checkbox"[^>]*name="ready_for_public"[^>]*checked/);
    publication.delete("ready_for_public");
    assert.match(await (await rpc("saveMeetingPublication", publication)).text(), /success/);
    assert.equal(meetingPublished, false);

    const changeDevotionalText = new FormData();
    changeDevotionalText.set("meeting_id", editableId);
    changeDevotionalText.set("note::devotional::text", "Fixture revised agenda note");
    assert.match(await (await rpc("saveMeetingAgenda", changeDevotionalText)).text(), /agenda changed/i);
    assert.match(await (await rpc("saveMeetingAgenda", buildAgendaPatch(changeDevotionalText, [
      { "note::devotional::text": sacramentDevotional },
    ]))).text(), /success/);
    const revisedAgenda = await app.fetch(new Request(`http://localhost/meetings/${editableId}/planning`, { headers: { Cookie: cookie } }));
    assert.match(await revisedAgenda.text(), /Fixture revised agenda note/);

    const changePrayer = new FormData();
    changePrayer.set("meeting_id", editableId);
    changePrayer.set("role::opening_prayer", historyPersonId);
    assert.match(await (await rpc("saveMeetingAgenda", buildAgendaPatch(changePrayer, [{ "role::opening_prayer": "" }]))).text(), /success/);
    assert.equal(sacramentPrayerAssignment, historyPersonId);

    const olderDraft = new FormData();
    olderDraft.set("meeting_id", editableId);
    olderDraft.set("role::opening_prayer", "");
    olderDraft.set("note::devotional::text", "Fixture second agenda note");
    const oldSnapshot = [
      { "role::opening_prayer": "" },
      { "note::devotional::text": "Fixture revised agenda note" },
    ];
    const changedNoteOnly = buildAgendaPatch(olderDraft, oldSnapshot);
    assert.equal(changedNoteOnly.has("role::opening_prayer"), false);
    assert.deepEqual(JSON.parse(changedNoteOnly.get("agenda_baseline")), {
      "note::devotional::text": "Fixture revised agenda note",
    });
    olderDraft.set("role::opening_prayer", programId);
    const beforeStaleAgendaSave = requests.length;
    const staleAgendaResult = await (await rpc("saveMeetingAgenda", buildAgendaPatch(olderDraft, oldSnapshot))).text();
    assert.match(staleAgendaResult, /Someone else changed this part of the agenda/);
    assert.match(staleAgendaResult, /"conflict"/);
    assert.ok(requests.slice(beforeStaleAgendaSave).every(({ method }) => method === "GET"));
    assert.equal(sacramentPrayerAssignment, historyPersonId);

    competingDevotionalSave = "Fixture concurrently saved note";
    const lateConflict = await (await rpc("saveMeetingAgenda", changedNoteOnly)).text();
    assert.match(lateConflict, /An agenda note changed/);
    assert.match(lateConflict, /"conflict"/);
    assert.doesNotMatch(lateConflict, /"success"/);
    const latestAgenda = await app.fetch(new Request(planningUrl, { headers: { Cookie: cookie } }));
    assert.match(await latestAgenda.text(), /Fixture concurrently saved note/);

    const openYouth = (suffix, signedIn = true) => app.fetch(new Request(`http://localhost/youth-activities${suffix}`, {
      headers: signedIn ? { Cookie: cookie } : {},
    }));
    const changeYouth = (group) => {
      const form = new FormData();
      for (const [key, value] of Object.entries({
        action: "add", title: "Fixture youth outing", activity_date: "2099-12-16", group_name: group,
      })) form.set(key, value);
      return rpc("changeYouthActivity", form);
    };
    const signedOutYouth = await openYouth("/upcoming", false);
    assert.equal(new URL(signedOutYouth.headers.get("Location"), "http://localhost").pathname, "/login");
    assert.match(await (await openYouth("")).text(), /Upcoming youth activities/);
    const youthPlanningUrl = "http://localhost/youth-activity-planning";
    const openYouthPlanning = () => app.fetch(new Request(youthPlanningUrl, { headers: { Cookie: cookie } }));
    const signedOutYouthPlanning = await app.fetch(new Request(youthPlanningUrl));
    const youthLogin = new URL(signedOutYouthPlanning.headers.get("Location"), youthPlanningUrl);
    assert.equal(youthLogin.pathname, "/login");
    assert.equal(youthLogin.searchParams.get("next"), "/youth-activity-planning");
    const youthPlanning = await openYouthPlanning();
    assert.equal(youthPlanning.status, 200);
    const youthPlanningHtml = await youthPlanning.text();
    assert.match(youthPlanningHtml, /href="\/youth-activities\/upcoming"/);
    assert.doesNotMatch(youthPlanningHtml, /href="\/youth-activities\/manage\/rotations"/);
    const readonlyYouth = await (await openYouth("/combined-ym-yw?readonly=1")).text();
    assert.match(readonlyYouth, /Fixture combined outing/);
    assert.doesNotMatch(readonlyYouth, /Add and publish/);
    assert.match(await (await changeYouth("Combined YM/YW")).text(), /can’t manage/);
    assert.equal(youthActivityWrites.length, 0);
    canManageYouthActivities = true;
    const managedYouthPlanning = await (await openYouthPlanning()).text();
    assert.match(managedYouthPlanning, /href="\/youth-activities\/manage\/rotations"/);
    assert.match(managedYouthPlanning, /href="\/youth-activity-cancellations"/);
    assert.match(await (await openYouth("/combined-ym-yw")).text(), /Add and publish/);
    assert.match(await (await openYouth("/upcoming")).text(), /Deacons/);
    assert.match(await (await changeYouth("Unknown")).text(), /valid group/);
    assert.match(await (await changeYouth("Combined YM/YW")).text(), /success/);
    assert.equal(youthActivityWrites.length, 1);
    assert.equal(youthActivityWrites[0].action, "add");
    assert.equal(youthActivityWrites[0].patch.group_name, "Combined YM/YW");

    const dateForClass = new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver", dateStyle: "short" }).format(new Date())}T00:00:00Z`);
    dateForClass.setUTCDate(dateForClass.getUTCDate() + (10 - dateForClass.getUTCDay()) % 7);
    classFixtureDate = dateForClass.toISOString().slice(0, 10);
    assert.match(await (await openYouth("/manage/classes")).text(), /Deacons/);
    assert.equal((await openYouth("/manage/classes?class=unknown")).status, 404);
    const renderedClass = await (await openYouth(`/manage/classes?class=Deacons&through=${classFixtureDate}`)).text();
    assert.match(renderedClass, /Fixture class activity/);
    assert.match(renderedClass, /Editing a Combined activity updates it/);
    const classForm = new FormData();
    classForm.set("action", "save");
    classForm.set("activity_class", "Deacons");
    classForm.set("baseline", JSON.stringify([{
      activityDate: classFixtureDate, sourceGroupName: "Combined YM/YW", activityId: youthActivityId, isCombined: true,
      title: "Fixture class activity", location: "", developmentCategory: "", planningGroup: "", confirmed: false,
    }]));
    classForm.set(`${classFixtureDate}::Combined YM/YW::title`, "Updated fixture class activity");
    assert.match(await (await rpc("changeClassActivityPlan", classForm)).text(), /success/);
    assert.equal(youthActivityWrites[1].action, "class-save");
    assert.equal(youthActivityWrites[1].id, youthActivityId);
    classFixtureDate = undefined;
    const youthSchedule = (action, fields = {}) => {
      const form = new FormData();
      for (const [name, value] of Object.entries({ action, ...fields })) form.set(name, value);
      return rpc("changeYouthActivitySchedule", form);
    };
    assert.match(await (await openYouth("/manage")).text(), /Generate activities from rules/);
    assert.match(await (await openYouth("/manage/rotations")).text(), /Weekly Activity Type/);
    assert.match(await (await youthSchedule("rotation", { rotation_id: youthRotationId, month_1: "Builders of Faith" })).text(), /classes that attend/);
    assert.match(await (await youthSchedule("rotation", { rotation_id: youthRotationId, month_1: "Deacons" })).text(), /success/);
    assert.equal(rotationMonths.length, 12);
    assert.equal(rotationMonths[0].group_name, "Deacons");
    assert.match(await (await youthSchedule("weekly", { ym_week_1: "bogus" })).text(), /valid activity type/);
    const weekFields = {};
    for (let week = 1; week <= 5; week++) {
      weekFields[`ym_week_${week}`] = "quorum";
      weekFields[`yw_week_${week}`] = "class";
    }
    assert.match(await (await youthSchedule("weekly", weekFields)).text(), /success/);
    assert.equal(weeklyTypes.length, 10);
    assert.match(await (await youthSchedule("rule-add", { cadence: "weekly", day_of_week: "3", title: "Fixture youth rule", group_name: "Deacons" })).text(), /success/);
    assert.match(await (await openYouth("/manage")).text(), /Fixture youth rule/);
    assert.match(await (await youthSchedule("generate-combined", { through_date: "2026-02-30" })).text(), /valid end date/);
    assert.match(await (await youthSchedule("rule-delete", { id: youthRuleId })).text(), /success/);

    const cancelYouth = (action) => {
      const form = new FormData();
      for (const [name, value] of Object.entries({
        action, id: youthCancellationId, start_date: "2026-12-06", end_date: "2026-12-06", reason: "Fixture youth window", group_names: "Deacons",
      })) form.set(name, value);
      return rpc("changeYouthCancellationWindow", form);
    };
    assert.match(await (await cancelYouth("add")).text(), /success/);
    const cancellationPage = () => app.fetch(new Request("http://localhost/youth-activity-cancellations", { headers: { Cookie: cookie } }));
    assert.match(await (await cancellationPage()).text(), /Fixture youth window/);
    assert.match(await (await cancelYouth("remove")).text(), /success/);
    assert.doesNotMatch(await (await cancellationPage()).text(), /Fixture youth window/);
    canManageYouthActivities = false;

    const openEvents = (path, signedIn = true) => app.fetch(new Request(`http://localhost/${path}`, { headers: signedIn ? { Cookie: cookie } : {} }));
    const eventToday = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver", dateStyle: "short" }).format(new Date());
    const changeEvent = (action, fields = {}) => {
      const form = new FormData();
      for (const [key, value] of Object.entries({ action, ...fields })) form.set(key, value);
      return rpc("changeWardEvent", form);
    };
    assert.match(await (await openEvents("events?view=ward", false)).text(), /Fixture ward event/);
    assert.match(await (await openEvents("events?view=youth", false)).text(), /verified account/);
    assert.match(await (await openEvents("events?view=youth")).text(), /Fixture youth event/);
    assert.match(await (await changeEvent("add")).text(), /can’t manage/);
    canManageWardEvents = true;
    assert.match(await (await openEvents("ward-events")).text(), /Add and publish/);
    assert.match(await (await changeEvent("add", { event_date: "2026-02-30", title: "Invalid date" })).text(), /valid date/);
    assert.match(await (await changeEvent("add", { event_date: eventToday, title: "Fixture optional event" })).text(), /success/);
    assert.match(await (await openEvents("events?view=ward", false)).text(), /Fixture optional event/);
    assert.match(await (await changeEvent("draft", { id: wardEventId })).text(), /success/);
    assert.doesNotMatch(await (await openEvents("events?view=ward", false)).text(), /Fixture optional event/);
    assert.match(await (await openEvents("ward-events")).text(), /Fixture optional event/);
    assert.match(await (await changeEvent("rule-add", { cadence: "weekly", title: "Fixture recurring event",
      day_of_week: String(new Date(`${eventToday}T00:00:00Z`).getUTCDay()) })).text(), /success/);
    assert.match(await (await changeEvent("generate", { through_date: eventToday })).text(), /created/);
    assert.match(await (await changeEvent("generate", { through_date: eventToday })).text(), /skippedExisting/);
    assert.equal(wardGeneration.length, 1);
    assert.match(await (await changeEvent("rule-delete", { id: wardRuleId })).text(), /success/);
    assert.match(await (await changeEvent("delete", { id: wardEventId })).text(), /success/);
    assert.equal(wardEvent, null);
    canManageWardEvents = false;

    const teachingPage = (path) => app.fetch(new Request(`http://localhost/${path}`, { headers: { Cookie: cookie } }));
    const dateForTeaching = new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver", dateStyle: "short" }).format(new Date())}T00:00:00Z`);
    dateForTeaching.setUTCDate(dateForTeaching.getUTCDate() + (7 - dateForTeaching.getUTCDay()) % 7);
    const sunday = dateForTeaching.toISOString().slice(0, 10);
    const lessonPath = `ym-yw-lessons?through=${sunday}`;
    const planPath = `youth-teaching-planning?class=Deacons&through=${sunday}`;
    const changeTeaching = (teachingClass) => rpc("saveTeachingChanges", {
      teachingClass, changes: [{ date: sunday, expected: null, next: {
        teacher_name: "Fixture teacher", topic: "Fixture topic", cancelled: false, cancellation_note: null, notes: "Fixture lesson note",
      } }],
    });
    assert.match(await (await teachingPage(lessonPath)).text(), /YM\/YW lessons/);
    assert.match(await (await teachingPage(planPath)).text(), /doesn’t have access/);
    assert.match(await (await changeTeaching("Deacons")).text(), /can’t edit/);
    assert.equal(teachingSaves.length, 0);
    canTeachDeacons = true;
    assert.match(await (await teachingPage(planPath)).text(), /Save All Changes/);
    assert.match(await (await changeTeaching("Teachers")).text(), /can’t edit/);
    assert.match(await (await changeTeaching("Deacons")).text(), /success/);
    assert.equal(teachingSaves.length, 1);
    assert.match(await (await teachingPage(lessonPath)).text(), /Fixture lesson note/);
    assert.match(await (await teachingPage("adult-teaching-planning")).text(), /don’t have any classes/);
    assert.match(await (await teachingPage("adult-teaching-lessons")).text(), /Elders Quorum and Relief Society lessons/);
    const teachingRedirect = await teachingPage("teaching-calendar");
    assert.equal(new URL(teachingRedirect.headers.get("Location"), "http://localhost").pathname, "/youth-teaching-planning");
    canTeachDeacons = false;

    const openRabnm = () => app.fetch(new Request("http://localhost/rabnm-planning", { headers: { Cookie: cookie } }));
    const updateRabnm = (action, fields = {}) => {
      const form = new FormData();
      for (const [key, value] of Object.entries({ action, plan_id: rabnmId, type: "baby_blessing", baby_name: "Fixture baby", ...fields })) {
        form.set(key, value);
      }
      return rpc("changeRabnmQueue", form);
    };
    assert.match(await (await openRabnm()).text(), /doesn’t have access/);
    assert.match(await (await updateRabnm("create")).text(), /can’t manage/);
    assert.equal(rabnmActions.length, 0);
    canManageRabnm = true;
    assert.match(await (await updateRabnm("create", { event_date: "2026-02-30" })).text(), /valid dates/);
    assert.match(await (await updateRabnm("create")).text(), /success/);
    assert.match(await (await openRabnm()).text(), /Fixture baby/);
    assert.match(await (await updateRabnm("place", { meeting_id: programId })).text(), /can’t edit/);
    const openRabnmMeeting = () => app.fetch(new Request(`http://localhost/meetings/${editableId}/planning`, { headers: { Cookie: cookie } }));
    assert.match(await (await openRabnmMeeting()).text(), /Add to meeting/);
    assert.match(await (await updateRabnm("place", { meeting_id: editableId })).text(), /success/);
    assert.match(await (await openRabnmMeeting()).text(), /Return to queue/);
    assert.doesNotMatch(await (await openRabnm()).text(), /Fixture baby/);
    assert.match(await (await updateRabnm("return", { meeting_id: editableId })).text(), /success/);
    assert.match(await (await openRabnm()).text(), /Fixture baby/);
    assert.match(await (await updateRabnm("remove")).text(), /success/);
    assert.equal(rabnmPlan, null);
    const editWardCalling = (action, id) => rpc("editMeetingCalling", {
      meetingId: id, planId: wardCallingPlanId, side: "new_calling", action,
      ...(action === "place" ? { personId: historyPersonId } : { itemId: wardCallingItemId }),
    });
    assert.match(await (await openRabnmMeeting()).text(), /Fixture Ward Business calling/);
    assert.match(await (await editWardCalling("place", programId)).text(), /edit Ward Business/);
    assert.match(await (await editWardCalling("place", editableId)).text(), /success/);
    assert.match(await (await openRabnmMeeting()).text(), /Return to calling planning/);
    assert.match(await (await editWardCalling("return", editableId)).text(), /success/);
    assert.doesNotMatch(await (await openRabnmMeeting()).text(), /Return to calling planning/);
    const beforeReorder = await (await openRabnmMeeting()).text();
    assert.match(beforeReorder, /Reorder Callings[\s\S]*Reorder Releases/);
    const order = ["release", "new_calling", "recognition", "advancement", "baptism", "new_member", "baby_blessing"];
    const reorderWardBusiness = (meetingId, requested = order) => rpc("editWardBusinessSectionOrder", {
      meetingId, expected: savedWardBusinessOrder, order: requested,
    });
    assert.match(await (await reorderWardBusiness(programId)).text(), /can’t reorder Ward Business/);
    assert.match(await (await reorderWardBusiness(editableId, Array(7).fill("release"))).text(), /Choose an order/);
    assert.match(await (await reorderWardBusiness(editableId)).text(), /success/);
    assert.match(await (await openRabnmMeeting()).text(), /Reorder Releases[\s\S]*Reorder Callings/);
    recognitions = [
      { id: firstWardRecognition, type: "recognition", detail: "Fixture first recognition" },
      { id: secondWardRecognition, type: "recognition", detail: "Fixture second recognition" },
    ];
    const reorderRecognition = (meetingId) => rpc("editWardBusinessItemOrder", {
      meetingId, section: "recognition",
      expected: [firstWardRecognition, secondWardRecognition], order: [secondWardRecognition, firstWardRecognition],
    });
    assert.match(await (await openRabnmMeeting()).text(), /Reorder Fixture first recognition[\s\S]*Reorder Fixture second recognition/);
    assert.match(await (await reorderRecognition(programId)).text(), /can’t reorder Ward Business/);
    assert.match(await (await reorderRecognition(editableId)).text(), /success/);
    assert.match(await (await openRabnmMeeting()).text(), /Reorder Fixture second recognition[\s\S]*Reorder Fixture first recognition/);
    const previousConduct = canConduct;
    canConduct = true;
    const conductingRecognitionOrder = await app.fetch(new Request(`http://localhost/meetings/${editableId}/conducting`, {
      headers: { Cookie: cookie },
    }));
    assert.match(await conductingRecognitionOrder.text(), /Fixture second recognition[\s\S]*Fixture first recognition/);
    canConduct = previousConduct;
    recognitions = [];
    canManageRabnm = false;

    const openRoster = (suffix = "", signedIn = true) => app.fetch(new Request(`http://localhost/callings${suffix}`, {
      headers: signedIn ? { Cookie: cookie } : {},
    }));
    const createRosterCalling = (prefix) => {
      const fields = new FormData();
      fields.set("name", "  Fixture activity coordinator  ");
      fields.set("title_prefix", prefix);
      return rpc("addCalling", fields);
    };
    assert.equal(new URL((await openRoster("", false)).headers.get("Location"), "http://localhost").pathname, "/login");
    assert.match(await (await openRoster()).text(), /doesn’t have access/);
    assert.match(await (await createRosterCalling("Bishop")).text(), /cannot manage callings/);
    canManageCallings = true;
    assert.match(await (await openRoster()).text(), /Fixture ward clerk/);
    assert.match(await (await openRoster(`/${callingId}`)).text(), /Fixture Member/);
    assert.equal((await openRoster("/invalid")).status, 404);
    assert.match(await (await createRosterCalling("Invalid")).text(), /valid title prefix/);
    assert.equal(roster.length, 1);
    assert.match(await (await createRosterCalling("President")).text(), /success/);
    assert.equal(roster[1].title_prefix, "President");
    assert.equal(roster[1].name, "Fixture activity coordinator");
    assert.match(await (await openRoster()).text(), /Fixture activity coordinator/);
    canManageCallings = false;

    const openCallingPlan = (suffix = "") => app.fetch(new Request(`http://localhost/calling-planning${suffix}`, { headers: { Cookie: cookie } }));
    const submitCallingChange = (name, fields) => {
      const form = new FormData();
      for (const [key, value] of Object.entries(fields)) form.append(key, value);
      return rpc(name, form);
    };
    assert.match(await (await openCallingPlan()).text(), /doesn’t have access/);
    assert.match(await (await submitCallingChange("addCallingChange", { calling_id: callingId })).text(), /cannot manage/);
    canPlanCallings = true;
    assert.match(await (await openCallingPlan(`?calling=${callingId}`)).text(), /Filtered to (?:<!-- -->)?Fixture ward clerk/);
    assert.match(await (await submitCallingChange("addCallingChange", { calling_id: callingId, date_initiated: "2026-12-06" })).text(), /success/);
    const [plan] = callingChanges;
    assert.equal(plan.release_status, "to_be_released");
    assert.equal(plan.release_person_id, "fixture-person");
    assert.match(await (await submitCallingChange("saveCallingChanges", { [`${plan.id}::notes`]: "A notes-only edit" })).text(), /success/);
    assert.deepEqual(Object.keys(callingPatches[0]).sort(), ["notes", "updated_at"]);
    assert.equal(plan.release_status, "to_be_released");
    assert.match(await (await submitCallingChange("duplicateCallingChange", {
      calling_id: roster[1].id, calling_status: "approved", notes: "Fixture duplicate",
    })).text(), /success/);
    assert.match(await (await openCallingPlan()).text(), /Fixture duplicate/);
    assert.doesNotMatch(await (await openCallingPlan(`?calling=${callingId}`)).text(), /Fixture duplicate/);
    assert.match(await (await rpc("deleteCallingChange", callingChanges[1].id)).text(), /success/);
    assert.equal(callingChanges.length, 1);
    assert.match(await (await submitCallingChange("saveCallingChanges", { [`${plan.id}::release_status`]: "to_announce" })).text(), /success/);
    assert.match(await (await openCallingPlan()).text(), /Ready to announce/);
    assert.match(await (await submitCallingChange("announceCallingChange", { planning_id: plan.id, meeting_id: editableId })).text(), /success/);
    assert.doesNotMatch(await (await openCallingPlan()).text(), /Ready to announce/);
    canPlanCallings = false;

    const openMeetingTool = (path, signedIn = true) => app.fetch(new Request(`http://localhost/${path}`, {
      headers: signedIn ? { Cookie: cookie } : {},
    }));
    const sendReminderMessage = (id, recipients, subject = "Fixture editable subject") => {
      const form = new FormData();
      form.set("meeting_id", id);
      form.set("subject", subject);
      form.set("body", "Fixture editable body");
      for (const recipient of recipients) form.append("recipient_id", recipient);
      return rpc("sendMeetingReminder", form);
    };
    for (const route of ["meeting-planning", "meeting-reminder-email"]) {
      const response = await openMeetingTool(route, false);
      assert.equal(new URL(response.headers.get("Location"), "http://localhost").pathname, "/login");
    }
    assert.doesNotMatch(await (await openMeetingTool("meeting-planning")).text(), /href="\/meeting-reminder-email"/);
    assert.match(await (await openMeetingTool("meeting-reminder-email")).text(), /doesn’t have access/);
    assert.match(await (await sendReminderMessage(councilId, [historyPersonId])).text(), /cannot send/);
    canSendMeetingReminders = true;
    assert.match(await (await openMeetingTool("meeting-planning")).text(), /href="\/meeting-reminder-email"/);
    const compose = await openMeetingTool(`meeting-reminder-email?meeting=${councilId}`);
    assert.match(compose.headers.get("Cache-Control"), /private, no-store/);
    const draft = await compose.text();
    assert.match(draft, /Opening Prayer: Fixture prayer assignee/);
    assert.match(draft, /prayer@example.test/);
    assert.match(draft, new RegExp(`/meetings/${councilId}`));
    assert.match(await (await sendReminderMessage(editableId, [historyPersonId])).text(), /no longer available/);
    assert.match(await (await sendReminderMessage(councilId, ["outside@example.test"])).text(), /recipient from the list/);
    assert.match(await (await sendReminderMessage(councilId, [historyPersonId, roster[0].id])).text(), /no longer eligible/);
    assert.match(await (await sendReminderMessage(councilId, [historyPersonId], "Header\nInjection")).text(), /subject on one line/);
    reminderMeetingCancelled = true;
    assert.match(await (await sendReminderMessage(councilId, [historyPersonId])).text(), /no longer available/);
    reminderMeetingCancelled = false;
    assert.equal(reminderMessages.length, 0);
    assert.match(await (await sendReminderMessage(councilId, [historyPersonId, historyPersonId])).text(), /sentCount.*1/);
    assert.deepEqual(reminderMessages[0], {
      from: "sender@example.test", to: "sender@example.test", bcc: [{ name: "", address: "prayer@example.test" }],
      subject: "Fixture editable subject", text: "Fixture editable body",
    });
    rejectReminderRecipients = true;
    assert.match(await (await sendReminderMessage(councilId, [historyPersonId])).text(), /rejected 1 of 1/);
    canSendMeetingReminders = false;

    const gridEdit = {
      meeting_id: councilId, role: "opening_prayer", calling_id: null, expected_person_id: historyPersonId,
    };
    const saveRotation = (edits = [gridEdit]) => rpc("changeRotation", { action: "save", type: "ward-council", edits });
    assert.match(await (await openMeetingTool("rotations?type=ward-council")).text(), /doesn’t have access/);
    assert.match(await (await saveRotation()).text(), /cannot manage assignment rotations/);
    canManageRotations = true;
    assert.match(await (await openMeetingTool("meeting-planning")).text(), /href="\/rotations"/);
    const rotationsPage = await openMeetingTool("rotations?type=ward-council&through=2099-12-31");
    assert.equal(rotationsPage.status, 200);
    const rotationsHtml = await rotationsPage.text();
    assert.match(rotationsHtml, /Fixture council secretary/);
    assert.match(rotationsHtml, /Opening Prayer/);
    assert.match(rotationsHtml, /2099-12-31/);
    assert.match(await (await saveRotation([gridEdit, gridEdit])).text(), /only be changed once/);
    assert.equal(gridWrites.length, 0);
    assert.match(await (await saveRotation()).text(), /clearedVacant/);
    assert.deepEqual(gridWrites, [{ p_type: "ward-council", p_edits: [gridEdit] }]);
    await rpc("changeRotation", { action: "reorder", rotationId: prayerRotationId, ids: [prayerMemberId] });
    assert.deepEqual(rotationOrderWrites, [{ p_rotation_id: prayerRotationId, p_members: [prayerMemberId] }]);
    canManageRotations = false;

    const editGrant = (scope, edits) => rpc("saveCallingGrants", { scope, edits });
    const byCalling = { by: "calling", id: callingId };
    const byFeature = { by: "feature", id: "verify_logins" };
    assert.match(await (await openMeetingTool("admin/calling-features")).text(), /doesn’t have access/);
    assert.match(await (await editGrant(byCalling, [{ id: "verify_logins", enabled: true }])).text(), /cannot manage calling permissions/);
    assert.equal(callingGrantWrites.length, 0);
    peopleAdminGrants = ["table_admin_callings"];
    assert.match(await (await openMeetingTool("admin")).text(), /href="\/admin\/calling-features"/);
    assert.match(await (await openMeetingTool("admin")).text(), /href="\/admin\/feature-callings"/);
    const callingGrantPage = await openMeetingTool(`admin/calling-features?calling=${callingId}`);
    assert.match(callingGrantPage.headers.get("Cache-Control"), /private, no-store/);
    assert.match(await callingGrantPage.text(), /Save permissions/);
    await editGrant(byCalling, [{ id: "verify_logins", enabled: true }]);
    assert.deepEqual(callingGrantWrites[0], [{ calling_id: callingId, feature_key: "verify_logins", enabled: true }]);
    const reverse = await (await openMeetingTool("admin/feature-callings?feature=verify_logins")).text();
    assert.match(reverse, /type="checkbox" checked=""/);
    await editGrant(byFeature, [{ id: callingId, enabled: false }]);
    assert.deepEqual(callingGrantWrites[1], [{ calling_id: callingId, feature_key: "verify_logins", enabled: false }]);
    const revisited = await (await openMeetingTool(`admin/calling-features?calling=${callingId}`)).text();
    assert.doesNotMatch(revisited, /type="checkbox" checked=""/);
    peopleAdminGrants = [];

    const adminRoutes = ["archived-people", "verify-logins", "person-callings", "merge-people"];
    for (const path of adminRoutes) {
      const signedOut = await openMeetingTool(`admin/${path}`, false);
      assert.equal(new URL(signedOut.headers.get("Location"), "http://localhost").pathname, "/login");
      const denied = await openMeetingTool(`admin/${path}`);
      assert.match(await denied.text(), /doesn’t have access/);
    }
    const changePerson = (data) => rpc("changePeopleAdmin", data);
    assert.match(await (await changePerson({ action: "merge", keepId: keepPersonId, removeId: duplicatePersonId })).text(), /cannot do this/);
    peopleAdminGrants = ["table_admin_people", "verify_logins", "table_admin_callings", "merge_people"];
    const peopleAdminIndex = await (await openMeetingTool("admin")).text();
    for (const path of adminRoutes) assert.match(peopleAdminIndex, new RegExp(`href="/admin/${path}"`));
    assert.match(await (await openMeetingTool("admin/archived-people")).text(), /Fixture archived person/);
    assert.match(await (await changePerson({ action: "delete", id: keepPersonId })).text(), /no longer archived/);
    await changePerson({ action: "restore", id: archivedPersonId });
    assert.doesNotMatch(await (await openMeetingTool("admin/archived-people")).text(), /Fixture archived person/);

    const verification = await openMeetingTool("admin/verify-logins");
    assert.match(verification.headers.get("Cache-Control"), /private, no-store/);
    assert.match(await verification.text(), /verify-fixture@example.test/);
    assert.match(await (await changePerson({ action: "verify", profileId: pendingLoginId, personId: keepPersonId, name: "Conflict" })).text(), /Choose an existing person or enter a new name/);
    await changePerson({ action: "verify", profileId: pendingLoginId, personId: keepPersonId, name: "" });
    assert.deepEqual(peopleAdminWrites[0], { p_profile_id: pendingLoginId, p_person_id: keepPersonId, p_name: "" });
    assert.match(await (await openMeetingTool("admin/verify-logins")).text(), /No logins waiting for verification/);

    assert.match(await (await openMeetingTool(`admin/person-callings?person=${keepPersonId}`)).text(), /Save callings/);
    const changes = [{ id: callingId, expected_holder_id: null, assign: true }];
    await changePerson({ action: "callings", personId: keepPersonId, changes });
    assert.deepEqual(peopleAdminWrites[1], { p_person_id: keepPersonId, p_changes: changes });

    const comparePeople = `admin/merge-people?keep=${keepPersonId}&remove=${duplicatePersonId}`;
    assert.match(await (await openMeetingTool(comparePeople)).text(), /callings.*current_holder_id/);
    await changePerson({ action: "merge", keepId: keepPersonId, removeId: duplicatePersonId });
    assert.deepEqual(peopleAdminWrites[2], { keep_id: keepPersonId, remove_id: duplicatePersonId });
    assert.match(await (await openMeetingTool(comparePeople)).text(), /no longer available/);
    peopleAdminGrants = [];

    const changeAgenda = (scope, edit) => rpc("changeMeetingTemplate", { scope, edit });
    const defaultAgenda = { typeId: agendaTypeId, format: "primary_program" };
    const meetingAgenda = { meetingId: editableId };
    const addAgendaBlock = { action: "add", elementId: agendaElementId };
    assert.match(await (await openMeetingTool("admin/meeting-templates")).text(), /doesn’t have access/);
    assert.match(await (await changeAgenda(defaultAgenda, addAgendaBlock)).text(), /can’t edit this agenda/);
    canPlan = false;
    assert.match(await (await openMeetingTool(`meetings/${editableId}/template`)).text(), /don’t have access/);
    assert.match(await (await changeAgenda(meetingAgenda, addAgendaBlock)).text(), /can’t edit this agenda/);
    canPlan = true;
    const archivedTemplate = await openMeetingTool(`meetings/${programId}/template`);
    assert.equal(new URL(archivedTemplate.headers.get("Location"), "http://localhost").pathname, `/meetings/${programId}/archived`);
    assert.match(await (await changeAgenda({ meetingId: programId }, addAgendaBlock)).text(), /can’t edit this agenda/);
    const ownAgenda = await openMeetingTool(`meetings/${editableId}/template`);
    assert.match(ownAgenda.headers.get("Cache-Control"), /private, no-store/);
    const ownAgendaHtml = await ownAgenda.text();
    assert.match(ownAgendaHtml, /Fixture announcement block/);
    assert.match(ownAgendaHtml, /Save as default template/);
    await changeAgenda(meetingAgenda, addAgendaBlock);
    await changeAgenda(meetingAgenda, { action: "publish" });

    canAdminTemplates = true;
    assert.match(await (await openMeetingTool("admin")).text(), /href="\/admin\/meeting-templates"/);
    const templatesPage = await openMeetingTool("admin/meeting-templates?type=sacrament-meeting&format=primary_program");
    assert.match(await templatesPage.text(), /aria-current="page"[^>]*>Primary Program/);
    await changeAgenda(defaultAgenda, addAgendaBlock);
    assert.deepEqual(agendaEdits, [
      { p_action: "add", p_meeting_id: editableId, p_element_id: agendaElementId },
      { p_action: "publish", p_meeting_id: editableId },
      { p_action: "add", p_type_id: agendaTypeId, p_format: "primary_program", p_element_id: agendaElementId },
    ]);
    canAdminTemplates = false;

    const applyMeetingFormat = (id, format) => {
      const form = new FormData();
      form.set("meeting_id", id);
      form.set("special_format", format);
      return rpc("saveSacramentMeetingFormat", form);
    };
    const changeVisitor = (id, edit) => rpc("changeSacramentVisitor", { id, edit });
    const guest = { action: "add", value: { personId: null, guestName: "  Fixture visiting guest  " } };
    canPlan = false;
    assert.match(await (await applyMeetingFormat(editableId, "primary_program")).text(), /can’t edit/);
    assert.match(await (await changeVisitor(editableId, guest)).text(), /can’t edit/);
    canPlan = true;
    assert.match(await (await applyMeetingFormat(programId, "primary_program")).text(), /can’t edit/);
    assert.match(await (await changeVisitor(programId, guest)).text(), /can’t edit/);
    assert.match(await (await changeVisitor(editableId, {
      action: "add", value: { personId: historyPersonId, guestName: "Two identities" },
    })).text(), /Choose one person/);
    assert.equal(formatWrites.length, 0);
    assert.equal(visitorWrites.length, 0);
    assert.match(await (await applyMeetingFormat(editableId, "primary_program")).text(), /success/);
    assert.deepEqual(formatWrites, [{ p_meeting_id: editableId, p_format: "primary_program" }]);
    assert.match(await (await changeVisitor(editableId, guest)).text(), /success/);
    const planWithGuest = await (await openMeetingTool(`meetings/${editableId}/planning`)).text();
    assert.match(planWithGuest, /value="primary_program" selected=""/);
    assert.match(planWithGuest, /Fixture visiting guest/);
    const legacyVisitorForm = new FormData();
    legacyVisitorForm.set("meeting_id", editableId);
    legacyVisitorForm.set("agenda_baseline", JSON.stringify({ "visiting_authority::0::guest_name": "Fixture visiting guest" }));
    legacyVisitorForm.set("visiting_authority::0::guest_name", "Old form replacement");
    assert.match(await (await rpc("saveMeetingAgenda", legacyVisitorForm)).text(), /agenda changed/);
    assert.equal(visitingRows[0].guest_name, "Fixture visiting guest");
    assert.match(await (await changeVisitor(editableId, {
      action: "remove", visitorId: visitingRows[0].id, expected: { personId: null, guestName: "Fixture visiting guest" },
    })).text(), /success/);
    assert.doesNotMatch(await (await openMeetingTool(`meetings/${editableId}/planning`)).text(), /Fixture visiting guest/);

    const editMeetingPull = (meetingId, blockId, edit) => rpc("changeMeetingAnnouncement", { meetingId, blockId, edit });
    const loadPullPlanning = () => openMeetingTool(`meetings/${editableId}/planning`);
    const addAnnouncement = { action: "add", announcementId: pullableId };
    canPlan = false;
    assert.match(await (await editMeetingPull(editableId, announcementBlockId, addAnnouncement)).text(), /can’t edit/);
    canPlan = true;
    assert.match(await (await editMeetingPull(programId, announcementBlockId, addAnnouncement)).text(), /can’t edit/);
    let pullPlanning = await (await loadPullPlanning()).text();
    assert.match(pullPlanning, /Fixture block announcement/);
    assert.doesNotMatch(pullPlanning, /Lapsed block announcement/);
    assert.equal(meetingPullEdits.length, 0);
    await editMeetingPull(editableId, anotherAnnouncementBlockId, addAnnouncement);
    assert.equal(placedBlock, anotherAnnouncementBlockId);
    pullPlanning = await (await loadPullPlanning()).text();
    assert.match(pullPlanning, /Fixture announcement details/);
    assert.doesNotMatch(pullPlanning, /Add to block/);
    canConduct = true;
    const announcementScript = await (await openMeetingTool(`meetings/${editableId}/conducting`)).text();
    assert.match(announcementScript, /Fixture block announcement/);
    canConduct = false;
    await editMeetingPull(editableId, anotherAnnouncementBlockId, { action: "reorder", expected: [pullableId], order: [pullableId] });
    assert.deepEqual(meetingPullEdits[1].p_expected, [pullableId]);
    await editMeetingPull(editableId, anotherAnnouncementBlockId, { action: "remove", announcementId: pullableId });
    assert.doesNotMatch(await (await loadPullPlanning()).text(), /Fixture announcement details/);

    canPlan = false;
    assert.doesNotMatch(await (await openMeetingTool(`meetings/${programId}/archived`)).text(), /Archived fixture notice/);
    canPlan = true;
    const sacramentArchive = await openMeetingTool(`meetings/${programId}/archived`);
    assert.equal(sacramentArchive.status, 200);
    assert.match(sacramentArchive.headers.get("Cache-Control"), /private, no-store/);
    assert.match(await sacramentArchive.text(), /Archived fixture notice/);
    assert.doesNotMatch(await (await openMeetingTool(`meetings/${editableId}/archived`)).text(), /Archived fixture notice/);

    const addBishopricAction = () => {
      const fields = new FormData();
      fields.set("meeting_id", bishopricId);
      fields.set("description", "Set up the meeting");
      fields.set("due_date", "2099-12-06");
      fields.set("assigned_to_id", "");
      return rpc("addCollaborativeActionItem", fields);
    };
    assert.match(await (await addBishopricAction()).text(), /can’t add an action item/);
    assert.equal(newBishopricActions.length, 0);
    councilFeature = "bishopric_meeting_planning";
    assert.match(await (await openMeetingTool(`meetings/${bishopricId}/planning`)).text(), /Add action item/);
    assert.match(await (await addBishopricAction()).text(), /success/);
    assert.deepEqual(newBishopricActions, [{ meeting_id: bishopricId, description: "Set up the meeting", due_date: "2099-12-06", assigned_to_id: null }]);
    councilFeature = "ward_council_viewing";

    const resetForm = new FormData();
    resetForm.set("email", "local-reset@example.test");
    assert.match(await (await rpc("requestPasswordReset", resetForm)).text(), /success/);
    const reset = requests.find(({ url }) => url.pathname === "/auth/v1/recover");
    assert.equal(reset?.url.searchParams.get("redirect_to"),
      "https://ward-fixture.example/auth/callback?next=%2Fauth%2Fupdate-password");
    const reorderReview = (expected) => rpc("saveCollaborativeReviewOrder", {
      meetingId: councilId, expected, order: [reviewLate, reviewEarly], version: {},
    });
    assert.match(await (await reorderReview([reviewEarly, reviewLate])).text(), /reorder these announcements/);
    const carryAgendaItem = () => rpc("editCollaborativeAgendaStructure", {
      meetingId: councilId, action: "carry", sourceId: priorAgendaId,
    });
    councilFeature = "ward_council_planning";
    assert.match(await (await carryAgendaItem()).text(), /edit this agenda/);
    assert.deepEqual(agendaStructureEdits, []);
    const updateDevotional = () => rpc("saveCollaborativeAgendaField", {
      meetingId: councilId, key: "devotional",
      expected: { personId: null, text: "Fixture private devotional notes" },
      value: { personId: null, text: "Fixture edited devotional" },
    });
    councilFeature = "ward_council_viewing";
    assert.match(await (await updateDevotional()).text(), /can’t edit agenda fields/);
    const councilFieldsReadOnly = await (await openMeetingTool(`meetings/${councilId}`)).text();
    assert.doesNotMatch(councilFieldsReadOnly, /Fixture private devotional notes/);
    councilFeature = "ward_council_planning";
    canEditCouncilAgenda = true;
    const agendaPlanning = await (await openMeetingTool(`meetings/${councilId}/planning`)).text();
    assert.match(agendaPlanning, /Fixture earlier agenda/);
    assert.match(agendaPlanning, /Fixture prior council minutes/);
    assert.match(agendaPlanning, /Council opening prayer/);
    assert.match(agendaPlanning, /Fixture private devotional notes/);
    assert.match(await (await updateDevotional()).text(), /success/);
    assert.match(await (await openMeetingTool(`meetings/${councilId}/planning`)).text(), /Fixture edited devotional/);
    assert.match(agendaPlanning, /Fixture early review[\s\S]*Fixture late review/);
    assert.doesNotMatch(agendaPlanning, /Fixture expired review/);
    assert.match(await (await reorderReview([reviewEarly])).text(), /announcements changed/);
    assert.equal(savedReview.length, 0);
    assert.match(await (await reorderReview([reviewEarly, reviewLate])).text(), /success/);
    assert.match(await (await openMeetingTool(`meetings/${councilId}/planning`)).text(), /Fixture late review[\s\S]*Fixture early review/);
    assert.match(agendaPlanning, /Copy to this agenda/);
    assert.equal((await carryAgendaItem()).status, 200);
    assert.deepEqual(agendaStructureEdits, [{
      p_meeting_id: councilId, p_action: "carry", p_source_id: priorAgendaId,
    }]);
    canEditCouncilAgenda = false;
    councilFeature = "ward_council_viewing";

    const historyPage = (suffix = "") => app.fetch(new Request(`http://localhost/speaker-prayer-history${suffix}`, { headers: { Cookie: cookie } }));
    const historyChange = (fields) => rpc("changeAssignmentHistory", fields);
    const addHistory = (date) => historyChange({ action: "add", personId: historyPersonId, role: "speaker", date, notes: "Fixture assignment" });
    assert.match(await (await historyPage("/adults")).text(), /doesn’t have access/);
    assert.match(await (await addHistory("2026-12-06")).text(), /don’t have access/);
    assert.equal(historyRow, null);
    canSeeHistory = true;
    const historyHubStart = requests.length;
    assert.match(await (await historyPage()).text(), /Speakers \(adults\)/);
    assert.ok(!requests.slice(historyHubStart).some(({ url }) => url.pathname === "/rest/v1/speaker_prayer_history_import"));
    assert.match(await (await addHistory("2026-02-30")).text(), /valid date/);
    assert.match(await (await addHistory("2026-12-06")).text(), /success/);
    assert.match(await (await historyPage("/adults")).text(), /Fixture history speaker/);
    includeArchivedHistory = true;
    const archivedHistory = await (await historyPage("/adults")).text();
    assert.match(archivedHistory, /Fixture archived assignment/);
    assert.doesNotMatch(archivedHistory, /Fixture assignment/);
    assert.ok(requests.some(({ url }) => url.searchParams.get("meeting_type_id") === "eq.fixture-history-type" &&
      url.searchParams.get("cancelled") === "eq.false"));
    includeArchivedHistory = false;
    assert.doesNotMatch(await (await historyPage("/prayers")).text(), /<[^>]+>Fixture history speaker<\//);
    assert.equal((await historyPage("/invalid")).status, 404);
    assert.match(await (await historyChange({ action: "due", personId: historyPersonId, category: "speaker_adult", checked: true })).text(), /success/);
    assert.deepEqual(dueFlag, { person_id: historyPersonId, category: "speaker_adult" });
    assert.match(await (await historyChange({ action: "due", personId: historyPersonId, category: "speaker_adult", checked: false })).text(), /success/);
    assert.equal(dueFlag, null);
    assert.match(await (await historyChange({ action: "remove", entryId: historyEntryId })).text(), /success/);
    assert.equal(historyRow, null);
    canSeeHistory = false;

    const musicPage = () => app.fetch(new Request("http://localhost/music", { headers: { Cookie: cookie } }));
    assert.match(await (await musicPage()).text(), /doesn’t have access/);
    const musicText = "Date\tType\tHymn Number\tPiece Name\tPerformer\n2099-12-06\tOpening Hymn\tC20\t\tFixture Member";
    assert.match(await (await rpc("submitMusicPaste", musicText)).text(), /don’t have access/);
    assert.equal(pastedMusic.length, 0);
    canEnterMusic = true;
    assert.match(await (await musicPage()).text(), /Bulk Add Music/);
    assert.match(await (await rpc("submitMusicPaste", "2099-02-30\tOpening Hymn\tC20")).text(), /No valid rows/);
    assert.match(await (await rpc("writeAdminGridRow", { workspace: "music", table: "people", action: "delete", id: editableId })).text(), /don’t have access/);
    assert.match(await (await rpc("submitMusicPaste", musicText)).text(), /count/);
    assert.equal(pastedMusic.length, 1);
    assert.equal(pastedMusic[0].meeting_id, editableId);
    assert.equal(pastedMusic[0].individual_id, "fixture-person");
    assert.equal(pastedMusic[0].piece_name, "Fixture children’s hymn");
    canEnterMusic = false;

    const announcementForm = (fields = {}, filename) => {
      const form = new FormData();
      for (const [key, value] of Object.entries({
        title: "Fixture managed announcement", body: "A fixture update", organization: "Ward",
        announcement_type: "Event", audience: "Ward", where_announced: "Sacrament Meeting", ...fields,
      })) form.set(key, value);
      if (filename) form.set("image", new File([new Uint8Array([137, 80, 78, 71])], filename, { type: "image/png" }));
      return rpc("saveAnnouncement", form);
    };
    const openAnnouncements = (path) => app.fetch(new Request(`http://localhost${path}`, { headers: { Cookie: cookie } }));
    assert.match(await (await announcementForm()).text(), /permission to save/);
    assert.equal(managedAnnouncement, null);
    canAddAnnouncement = true;
    assert.match(await (await openAnnouncements("/submit/announcement")).text(), /Publish announcement/);
    assert.match(await (await announcementForm({ link_url: "mailto:example@example.com" })).text(), /HTTP or HTTPS link/);
    assert.match(await (await announcementForm({}, "first.png")).text(), /success/);
    const initialImage = managedAnnouncement.image_url;
    const initialPath = announcementStorage[0].path;
    assert.ok(initialImage.endsWith(initialPath));
    assert.equal(managedAnnouncement.status, "published");
    assert.match(await (await openAnnouncements("/announcements/public")).text(), /Fixture managed announcement/);
    assert.match(await (await announcementForm({ announcement_id: managedAnnouncementId })).text(), /permission to save/);
    canManageAnnouncements = true;
    assert.match(await (await openAnnouncements("/announcements")).text(), /Manage announcements/);
    assert.match(await (await openAnnouncements(`/announcements/${managedAnnouncementId}/edit`)).text(), /Save announcement/);
    const adminUrl = "/admin/announcements";
    const gridUrl = "/announcements/grid";
    assert.match(await (await openAnnouncements(gridUrl)).text(), /Fixture managed announcement/);
    assert.match(await (await openAnnouncements(adminUrl)).text(), /doesn’t have access/);
    const changeGrid = (workspace, table = "announcements") => rpc("writeAdminGridRow", {
      workspace, table, action: "update", id: managedAnnouncementId,
      patch: { body: "Fixture grid body", id: "forged-id", created_at: "unlisted-column" },
    });
    assert.match(await (await changeGrid("announcements", "people")).text(), /don’t have access/);
    assert.match(await (await changeGrid("admin")).text(), /don’t have access/);
    assert.match(await (await changeGrid("announcements")).text(), /success/);
    assert.deepEqual(lastAnnouncementPatch, { body: "Fixture grid body" });
    assert.equal((await openAnnouncements("/admin/constructor")).status, 404);

    canAdminAnnouncements = true;
    assert.match(await (await openAnnouncements("/admin")).text(), /href="\/admin\/announcements"/);
    assert.match(await (await openAnnouncements(adminUrl)).text(), /Fixture grid body/);
    assert.match(await (await changeGrid("admin")).text(), /success/);
    canAdminAnnouncements = false;
    rejectAnnouncementWrite = true;
    assert.match(await (await announcementForm({ announcement_id: managedAnnouncementId }, "rejected.png")).text(), /Could not save/);
    assert.equal(managedAnnouncement.image_url, initialImage);
    assert.deepEqual(announcementStorage.slice(1).map(({ operation }) => operation), ["upload", "remove"]);
    assert.equal(announcementStorage[1].path, announcementStorage[2].path);
    rejectAnnouncementWrite = false;
    assert.match(await (await announcementForm({ announcement_id: managedAnnouncementId }, "replacement.png")).text(), /success/);
    assert.notEqual(managedAnnouncement.image_url, initialImage);
    assert.deepEqual(announcementStorage.at(-1), { operation: "remove", path: initialPath });
    assert.match(await (await rpc("updateAnnouncementInbox", {
      kind: "announcement", id: managedAnnouncementId, action: "archived",
    })).text(), /success/);
    assert.doesNotMatch(await (await openAnnouncements("/announcements/public")).text(), /Fixture managed announcement/);
    canAddAnnouncement = false;
    canManageAnnouncements = false;

    const cronUrl = "http://localhost/api/cron/sweep-announcements";
    const callCron = (authorization) => app.fetch(new Request(cronUrl, { headers: authorization ? { Authorization: authorization } : {} }));
    const beforeCron = requests.length;
    assert.equal((await callCron("Bearer fixture-cron-secret")).status, 401);
    process.env.CRON_SECRET = "fixture-cron-secret";
    assert.equal((await callCron()).status, 401);
    assert.equal((await callCron("Bearer incorrect")).status, 401);
    assert.equal(requests.length, beforeCron);
    assert.equal(placementRuns, 0);

    const imageUrl = (name) => `${process.env.SUPABASE_URL}/storage/v1/object/public/announcement-images/${name}`;
    const lapsed = { ...announcement, start_date: "2000-01-01", status: "published" };
    archiveRows = [
      { ...lapsed, id: "sweep-expired", image_url: imageUrl("expired.png") },
      { ...lapsed, id: "sweep-ongoing", recurrence: "weekly", image_url: imageUrl("ongoing.png") },
      { ...lapsed, id: "sweep-archived", status: "archived", image_url: imageUrl("archived.png") },
      { ...lapsed, id: "sweep-postponed", image_url: imageUrl("postponed.png") },
      { ...lapsed, id: "sweep-retry", image_url: imageUrl("retry.png") },
    ];
    const beforeYouthRead = requests.length;
    const previousYouthGrant = canManageYouthActivities;
    canManageYouthActivities = true;
    await (await openYouth("/upcoming")).text();
    await (await openYouth("/manage/classes?class=Deacons")).text();
    canManageYouthActivities = previousYouthGrant;
    assert.ok(requests.slice(beforeYouthRead).every(({ method }) => method === "GET"));
    const beforeScheduledYouth = requests.length;
    const beforeCleanup = announcementStorage.length;
    const failedCron = await callCron("Bearer fixture-cron-secret");
    assert.equal(failedCron.status, 500);
    assert.ok(requests.slice(beforeScheduledYouth).some(({ url }) =>
      url.pathname === "/rest/v1/rpc/insert_missing_youth_activities"));
    assert.ok(requests.slice(beforeScheduledYouth).some(({ url }) => url.pathname === "/rest/v1/rpc/archive_completed_meetings"));
    assert.deepEqual(await failedCron.json(), { error: "Some scheduled work failed.", archived: 1, failed: 1, callingChangesPlaced: 2 });
    assert.deepEqual(archiveAttempts.map(({ id }) => id), ["sweep-expired", "sweep-postponed", "sweep-retry"]);
    assert.equal(archiveRows[0].status, "archived");
    assert.equal(archiveRows[0].image_url, null);
    assert.equal(archiveRows[3].status, "published");
    assert.equal(archiveRows[3].image_url, imageUrl("postponed.png"));
    assert.deepEqual(announcementStorage.slice(beforeCleanup), [{ operation: "remove", path: "expired.png" }]);
    failArchive = false;
    const retried = await callCron("Bearer fixture-cron-secret");
    assert.equal(retried.status, 200);
    assert.equal(retried.headers.get("Cache-Control"), "no-store");
    assert.deepEqual(await retried.json(), { ok: true, archived: 1, callingChangesPlaced: 0 });
    assert.deepEqual(announcementStorage.slice(beforeCleanup), [
      { operation: "remove", path: "expired.png" }, { operation: "remove", path: "retry.png" },
    ]);
    assert.deepEqual(await (await callCron("Bearer fixture-cron-secret")).json(), { ok: true, archived: 0, callingChangesPlaced: 0 });
    const cleanupFailureOffset = announcementStorage.length;
    archiveRows.push(
      { ...lapsed, id: "sweep-cleanup-unavailable", image_url: imageUrl("cleanup-unavailable.png") },
      { ...lapsed, id: "sweep-cleanup-available", image_url: imageUrl("cleanup-available.png") },
    );
    const cleanupFailure = await callCron("Bearer fixture-cron-secret");
    assert.equal(cleanupFailure.status, 200);
    assert.deepEqual(await cleanupFailure.json(), { ok: true, archived: 2, callingChangesPlaced: 0 });
    assert.ok(archiveRows.slice(-2).every((row) => row.status === "archived" && row.image_url === null));
    assert.deepEqual(announcementStorage.slice(cleanupFailureOffset).map(({ path }) => path).sort(),
      ["cleanup-available.png", "cleanup-unavailable.png"]);

    cleanupUnavailable = false;
    const cleanupRetry = await callCron("Bearer fixture-cron-secret");
    assert.deepEqual(await cleanupRetry.json(), { ok: true, archived: 0, callingChangesPlaced: 0 });
    assert.deepEqual(announcementStorage.slice(cleanupFailureOffset + 2),
      [{ operation: "remove", path: "cleanup-unavailable.png" }]);
    await callCron("Bearer fixture-cron-secret");
    assert.equal(announcementStorage.length, cleanupFailureOffset + 3);

    failPlacement = true;
    archiveRows.push({ ...lapsed, id: "sweep-ward-business-failure", image_url: null });
    const failedPlacement = await callCron("Bearer fixture-cron-secret");
    assert.equal(failedPlacement.status, 500);
    assert.deepEqual(await failedPlacement.json(), {
      error: "Some scheduled work failed.", archived: 1, failed: 0, callingChangesPlaced: null,
    });
    assert.equal(archiveRows.at(-1).status, "archived");
    failPlacement = false;

    const remindersUrl = "http://localhost/reminders";
    const openReminders = (suffix = "") => app.fetch(new Request(remindersUrl + suffix, { headers: { Cookie: cookie } }));
    const reminderForm = (fields = {}) => {
      const form = new FormData();
      const revision = fields.reminder_id === reminderId ? { reminder_revision: reminder.revision } : {};
      for (const [key, value] of Object.entries({ title: "Fixture reminder", scope: "personal", due_date: "2099-12-06", ...revision, ...fields })) {
        form.set(key, value);
      }
      return rpc("saveReminder", form);
    };
    const signedOutReminders = await app.fetch(new Request(remindersUrl));
    assert.equal(new URL(signedOutReminders.headers.get("Location"), remindersUrl).pathname, "/login");
    assert.match(await (await openReminders()).text(), /No reminders yet/);
    assert.match(await (await openReminders(`/${privateReminderId}/edit`)).text(), /isn’t available to edit/);
    assert.match(await (await rpc("setReminderStatus", { id: privateReminderId, status: "archived" })).text(), /isn’t available to edit/);
    assert.match(await (await reminderForm({ due_date: "2026-02-30" })).text(), /valid due date/);
    assert.match(await (await reminderForm({ is_recurring: "on", recurrence_type: "weekly", recurrence_days_of_week: "3.5" })).text(), /valid days/);
    assert.equal(reminderWrites, 0);
    assert.match(await (await reminderForm()).text(), /success/);
    assert.equal(reminder.person_id, "fixture-person");
    assert.equal(reminder.created_by_person_id, "fixture-person");
    assert.match(await (await openReminders()).text(), /Fixture reminder/);
    assert.match(await (await openReminders(`/${reminderId}/edit`)).text(), /Save reminder/);
    const originalReminderRevision = reminder.revision;
    assert.match(await (await reminderForm({ reminder_id: reminderId, title: "Newer draft" })).text(), /success/);
    const staleReminder = await reminderForm({ reminder_id: reminderId, reminder_revision: originalReminderRevision, title: "Older draft" });
    const conflict = await staleReminder.text();
    assert.match(conflict, /changed since you opened it/);
    assert.match(conflict, /conflict/);
    assert.equal(reminder.title, "Newer draft");
    assert.match(await (await reminderForm({ reminder_id: reminderId, scope: "calling", calling_id: reminderCallingId })).text(), /success/);
    assert.equal(reminder.person_id, null);
    assert.equal(reminder.calling_id, reminderCallingId);
    assert.match(await (await rpc("setReminderStatus", { id: reminderId, status: "archived" })).text(), /success/);
    assert.match(await (await openReminders()).text(), /Restore/);
    assert.match(await (await rpc("setReminderStatus", { id: reminderId, status: "active" })).text(), /success/);
    assert.match(await (await reminderForm({ reminder_id: reminderId, scope: "personal" })).text(), /success/);
    assert.equal(reminder.person_id, "fixture-person");
    assert.equal(reminder.calling_id, null);

    const scheduleUrl = "http://localhost/meeting-schedule";
    const openSchedule = () => app.fetch(new Request(scheduleUrl, { headers: { Cookie: cookie } }));
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver", dateStyle: "short" }).format(new Date());
    const applyRule = (action, minutes = "45") => {
      const form = new FormData();
      for (const [key, value] of Object.entries({
        action, rule_id: scheduleRuleId, meeting_type_id: "ward-council", cadence: "weekly",
        day_of_week: String(new Date(`${today}T00:00:00Z`).getUTCDay()), duration_minutes: minutes, time_of_day: "09:00",
      })) form.set(key, value);
      return rpc("changeMeetingSchedule", form);
    };
    const generate = (date) => {
      const form = new FormData();
      form.set("through_date", date);
      return rpc("runMeetingGeneration", form);
    };

    assert.match(await (await openSchedule()).text(), /You can’t manage the meeting schedule/);
    assert.match(await (await applyRule("add")).text(), /can’t manage/);
    assert.equal(scheduleRule, null);
    canManageSchedule = true;
    assert.match(await (await openSchedule()).text(), /Generate meetings/);
    assert.match(await (await applyRule("add", "3")).text(), /duration from 5/);
    assert.equal(scheduleRule, null);
    assert.match(await (await applyRule("add")).text(), /success/);
    assert.match(await (await openSchedule()).text(), /Fixture Ward Council/);
    assert.match(await (await applyRule("edit", "60")).text(), /success/);
    assert.equal(scheduleRule.duration_minutes, 60);
    assert.match(await (await applyRule("pause")).text(), /success/);
    assert.equal(scheduleRule.active, false);
    assert.match(await (await generate(today)).text(), /created/);
    assert.equal(generatedMeetings.length, 0);
    assert.match(await (await applyRule("resume")).text(), /success/);
    assert.match(await (await generate("2026-02-30")).text(), /valid end date/);
    assert.match(await (await generate(today)).text(), /created/);
    assert.deepEqual(generatedMeetings, [{
      meeting_type_id: councilTypeId, date: today, stage: "planning", time_of_day: "09:00", duration_minutes: 60,
    }]);
    assert.match(await (await generate(today)).text(), /skippedExisting/);
    assert.equal(generatedMeetings.length, 1);
    assert.match(await (await applyRule("delete")).text(), /success/);
    assert.equal(scheduleRule, null);
    canManageSchedule = false;

    const cancellationUrl = "http://localhost/meeting-cancellations";
    const openCancellations = () => app.fetch(new Request(cancellationUrl, { headers: { Cookie: cookie } }));
    const changeCancellation = (action, end = "2026-12-07") => {
      const form = new FormData();
      for (const [key, value] of Object.entries({
        action, window_id: cancellationId, start_date: "2026-12-05", end_date: end,
        reason: "  Fixture conference  ", meeting_type_slugs: "ward-council",
        cancel_youth_activities: "on", cancel_second_hour_classes: "on",
      })) form.set(key, value);
      return rpc("changeCancellationWindow", form);
    };
    assert.match(await (await openCancellations()).text(), /You can’t manage cancellation windows/);
    assert.match(await (await changeCancellation("add")).text(), /can’t manage/);
    assert.equal(cancellationWindow, null);
    canManageCancellations = true;
    assert.match(await (await openCancellations()).text(), /Add cancellation window/);
    assert.match(await (await changeCancellation("add", "2026-12-04")).text(), /before the start date/);
    assert.equal(cancellationWindow, null);
    assert.match(await (await changeCancellation("add")).text(), /success/);
    assert.match(await (await openCancellations()).text(), /Fixture conference/);
    const meetingCancellation = cancellationWrites.find(({ url }) => url.pathname === "/rest/v1/meetings");
    const youthCancellation = cancellationWrites.find(({ url }) => url.pathname === "/rest/v1/youth_activities");
    const classPlaceholders = cancellationWrites.find(({ url }) => url.searchParams.has("on_conflict"));
    const classCancellation = cancellationWrites.find(({ url }) => url.pathname === "/rest/v1/teaching_assignments" && !url.searchParams.has("on_conflict"));
    assert.deepEqual(meetingCancellation?.body, { cancelled: true, cancellation_note: "Fixture conference" });
    assert.equal(meetingCancellation.url.searchParams.get("meeting_type_id"), `in.(${councilTypeId})`);
    assert.deepEqual(meetingCancellation.url.searchParams.getAll("date"), ["gte.2026-12-05", "lte.2026-12-07"]);
    assert.deepEqual(youthCancellation?.url.searchParams.getAll("activity_date"), ["gte.2026-12-05", "lte.2026-12-07"]);
    assert.equal(classPlaceholders?.url.searchParams.get("on_conflict"), "class_date,class_name");
    assert.equal(classPlaceholders.body.length, 8);
    assert.deepEqual([...new Set(classPlaceholders.body.map(({ class_date }) => class_date))], ["2026-12-06"]);
    assert.equal(classCancellation?.url.searchParams.get("cancelled"), "eq.false");
    assert.equal(cancellationWrites.length, 4);
    assert.match(await (await changeCancellation("remove")).text(), /success/);
    assert.doesNotMatch(await (await openCancellations()).text(), /Fixture conference/);
    assert.equal(cancellationWrites.length, 4);
    canManageCancellations = false;

    const assignAgenda = () => rpc("assignDashboardAgenda", { itemId: unassignedId, meetingId: councilId });
    const createMeeting = (date) => {
      const form = new FormData();
      form.set("meeting_type_id", councilTypeId);
      form.set("date", date);
      form.set("time_of_day", "08:30");
      form.set("duration_minutes", "45");
      return rpc("createPlannedMeeting", form);
    };
    assert.match(await (await assignAgenda()).text(), /can’t assign/);
    assert.match(await (await createMeeting("2026-12-20")).text(), /can’t create/);
    assert.equal(agendaAssignments.length, 0);
    assert.equal(createdMeetings.length, 0);
    councilFeature = "ward_council_planning";
    const newMeetingPage = await app.fetch(new Request("http://localhost/meetings/new", { headers: { Cookie: cookie } }));
    assert.match(await newMeetingPage.text(), /Fixture Ward Council/);
    assert.match(await (await openDashboard()).text(), /Fixture unassigned item/);
    assert.match(await (await assignAgenda()).text(), /success/);
    assert.deepEqual(agendaAssignments, [{ meeting_id: councilId, sort_order: 30 }]);
    assert.match(await (await assignAgenda()).text(), /already have been assigned/);
    assert.doesNotMatch(await (await openDashboard()).text(), /Fixture unassigned item/);
    assert.match(await (await createMeeting("2026-12-06")).text(), new RegExp(councilId));
    assert.equal(createdMeetings.length, 0);
    assert.match(await (await createMeeting("2026-12-20")).text(), new RegExp(newCouncilId));
    assert.deepEqual(createdMeetings, [{
      meeting_type_id: councilTypeId, date: "2026-12-20", stage: "planning", time_of_day: "08:30", duration_minutes: 45,
    }]);
    councilFeature = "ward_council_viewing";

    const submissionUrl = "http://localhost/submit/agenda-item";
    const signedOutSubmission = await app.fetch(new Request(submissionUrl));
    assert.equal(new URL(signedOutSubmission.headers.get("Location"), submissionUrl).pathname, "/login");
    const submission = await app.fetch(new Request(submissionUrl, { headers: { Cookie: cookie } }));
    const submissionHtml = await submission.text();
    assert.match(submissionHtml, /<option value="ward-council">Fixture Ward Council/);
    assert.doesNotMatch(submissionHtml, /<option value="sacrament-meeting">/);

    const serverManifest = await readFile(new URL("../dist/server/server.js", import.meta.url), "utf8");
    const [, submitId] = serverManifest.match(/"([a-f0-9]+)": \{\s*functionName: "submitAgenda_createServerFn_handler"/);
    const postAgenda = (types, date) => {
      const body = new FormData();
      body.append("description", "Plan the service project");
      for (const type of types) {
        body.append("meeting_type", type);
        body.append("meeting_date", date);
      }
      return app.fetch(new Request(`http://localhost/_serverFn/${submitId}`, {
        method: "POST", headers: { Cookie: cookie, "x-tsr-serverFn": "true", Origin: "http://localhost" }, body,
      }));
    };
    assert.match(await (await postAgenda(["ward-council", "sacrament-meeting"], "2026-12-06")).text(), /meetings you attend/);
    assert.match(await (await postAgenda(["ward-council"], "2026-02-30")).text(), /valid date/);
    assert.equal(submittedItems.length, 0);
    assert.equal((await postAgenda(["ward-council", "ward-council"], "2026-12-06")).status, 200);
    assert.equal(submittedItems.length, 1);
    assert.equal(submittedItems[0].meeting_id, councilId);
    assert.equal(submittedItems[0].sort_order, 30);
    const creationStart = requests.length;
    assert.equal((await postAgenda(["ward-council"], "2026-12-13")).status, 200);
    assert.equal(submittedItems[1]?.meeting_id, newCouncilId);
    const creationRequests = requests.slice(creationStart);
    assert.ok(creationRequests.some(({ url, method }) => method === "POST" && url.pathname === "/rest/v1/meetings"));
    for (const table of ["meeting_templates", "rotations"]) {
      assert.ok(creationRequests.some(({ url }) => url.pathname === `/rest/v1/${table}` &&
        url.searchParams.get("meeting_type_id") === `eq.${councilTypeId}`));
    }

    councilStage = "archived";
    const councilArchive = await app.fetch(new Request(`${councilUrl}/archived`, { headers: { Cookie: cookie } }));
    const councilArchiveHtml = await councilArchive.text();
    assert.match(councilArchiveHtml, /Fixture council notes/);
    assert.match(councilArchiveHtml, /Fixture discussion notes/);
    assert.doesNotMatch(councilArchiveHtml, /Save notes/);

    councilStage = "planning";
    councilFeature = "ward_council_planning";
    const councilEdit = await app.fetch(new Request(`${councilUrl}/planning`, { headers: { Cookie: cookie } }));
    const councilEditHtml = await councilEdit.text();
    assert.match(councilEditHtml, /Save notes/);
    assert.match(councilEditHtml, /Save discussion notes/);

    councilFeature = "bishopric_meeting_planning";
    const bishopricEdit = await app.fetch(new Request(`http://localhost/meetings/${bishopricId}/planning`, { headers: { Cookie: cookie } }));
    const bishopricHtml = await bishopricEdit.text();
    assert.match(bishopricHtml, /Fixture bishopric minutes/);
    assert.match(bishopricHtml, /Confirm the room setup/);
    assert.match(bishopricHtml, /type="checkbox"/);

    const signOutResponse = await rpc("signOut", {});
    assert.equal(signOutResponse.status, 200);
    assert.ok(signOutResponse.headers.getSetCookie().some((header) => /Max-Age=0/i.test(header)));

    const invalidProgram = await app.fetch(new Request("http://localhost/meetings/not-an-id/public"));
    assert.equal(invalidProgram.status, 404);

    const missing = await app.fetch(new Request("http://localhost/unknown-page"));
    assert.equal(missing.status, 404);
  } finally {
    if (previousMailUser === undefined) delete process.env.GMAIL_SMTP_USER;
    else process.env.GMAIL_SMTP_USER = previousMailUser;
    if (previousMailPassword === undefined) delete process.env.GMAIL_SMTP_APP_PASSWORD;
    else process.env.GMAIL_SMTP_APP_PASSWORD = previousMailPassword;
    if (previousCronSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previousCronSecret;
    if (previousServiceKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previousServiceKey;
    if (previousAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = previousAppUrl;
    if (previousUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.SUPABASE_ANON_KEY;
    else process.env.SUPABASE_ANON_KEY = previousKey;
    await new Promise((resolve, reject) => upstream.close((error) => error ? reject(error) : resolve()));
  }
});
