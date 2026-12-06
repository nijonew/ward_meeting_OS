import { differs, oracleProperty, pass } from "@tanstack/oracles";
import fc from "fast-check";
import { resolveHymnTitle, resolveHymnUrl } from "../lib/data/hymnal-shared";
import { meetingFeature, type MeetingFeatureAction } from "../lib/data/meeting-features";
import { assembleView, type RawSacramentData } from "../lib/data/public-program-data";
import { hasFeature } from "../lib/supabase/session-user";

const meetingTypes = ["sacrament-meeting", "bishopric-meeting", "ward-council", "youth-council"] as const;
const actions: MeetingFeatureAction[] = ["viewing", "planning", "template", "agenda_items", "notes"];

oracleProperty({
  id: "meeting-permissions-scoped-by-type-and-action",
  owns: ["lib/data/meeting-features.ts#meetingFeature", "lib/supabase/session-user.ts#hasFeature"],
  law: {
    statement: "A grant for one meeting type and action authorizes exactly that pair, and a missing profile authorizes none.",
    authority: "Migration 060 defines individual grants for meeting type and action.",
    limits: "Tests exact feature matching. Route enforcement and database policies require integration tests.",
  },
  histories: meetingTypes.flatMap((type) => actions.flatMap((action) =>
    meetingTypes.flatMap((grantType) => actions.map((grantAction) => ({ type, action, grantType, grantAction }))),
  )),
  model: ({ type, action, grantType, grantAction }) => ({
    authorized: type === grantType && action === grantAction,
    anonymous: false,
  }),
  driver: ({ type, action, grantType, grantAction }, observe) => {
    const key = meetingFeature(type, action);
    const grant = meetingFeature(grantType, grantAction);
    observe("access", {
      authorized: hasFeature({ features: new Set([grant]), isLinked: true, display_name: null, email: null, personId: "fixture" }, key),
      anonymous: hasFeature(null, key),
    });
  },
  check: (_input, trace, expected) => differs("access", "meeting scope", trace[0]?.value, expected) ?? pass,
});

oracleProperty({
  id: "hymn-book-lookup",
  owns: ["lib/data/hymnal-shared.ts#resolveHymnTitle", "lib/data/hymnal-shared.ts#resolveHymnUrl"],
  law: {
    statement: "A bare hymn number resolves in the adult books. A C-prefixed number resolves in the children's book. Missing entries have no title or link.",
    authority: "Music reference numbering and public program links.",
    limits: "Uses numeric hymn references and fixtures with overlapping hymn numbers.",
  },
  histories: {
    arbitrary: fc.record({ number: fc.integer({ min: 1, max: 500 }), style: fc.constantFrom("adult", "upper", "lower", "missing") }),
    runs: 120, fixedSeeds: [101],
  },
  model: ({ style }) => style === "missing" ? [null, null]
    : style === "adult" ? ["Adult song", "https://example.test/adult"]
      : ["Children’s song", "https://example.test/children"],
  driver: ({ number, style }, observe) => {
    const index = [
      { songbook: "childrens_songbook", number: String(number), title: "Children’s song", url: "https://example.test/children" },
      { songbook: "hymnal_1985", number: String(number), title: "Adult song", url: "https://example.test/adult" },
    ];
    const input = style === "adult" ? ` ${number} `
      : style === "missing" ? String(number + 1)
        : style === "upper" ? `C${number}` : `c ${number}`;
    observe("reference", [resolveHymnTitle(input, index), resolveHymnUrl(input, index)]);
  },
  check: (_input, trace, expected) => differs("reference", "hymnal disambiguation", trace[0]?.value, expected) ?? pass,
});

oracleProperty({
  id: "public-program-teaching-order",
  owns: ["lib/data/public-program-data.ts#assembleView"],
  law: {
    statement: "The public program preserves the configured order of teaching items. A speaker without a confirmed record does not render.",
    authority: "Sacrament speakers and music workflow and public program order.",
    limits: "Checks rendering data after the server has filtered confirmed speakers. Tests do not model other program sections.",
  },
  histories: {
    arbitrary: fc.record({
      order: fc.shuffledSubarray(["speaker_1", "primary_program", "testimony", "speaker_2"], { minLength: 1 }),
      confirmed: fc.boolean(),
    }),
    runs: 100, fixedSeeds: [46],
  },
  model: ({ order, confirmed }) => order.flatMap((key) => {
    if (key === "primary_program") return ["Primary Program"];
    if (key === "testimony") return ["Testimonies"];
    return key === "speaker_1" && confirmed ? ["Guest speaker"] : [];
  }),
  driver: ({ order, confirmed }, observe) => {
    const raw: RawSacramentData = {
      specialFormat: "standard", assignments: [],
      adults: confirmed ? [{ slot: "speaker_1", speaker_id: null, guest_speaker_name: "Guest speaker", topic: null }] : [],
      youth: [], music: [], rabnm: [], rabnmPeopleByRabnmId: new Map(), nameById: new Map(),
    };
    const view = assembleView({ title: "Sacrament Meeting", date: "2026-12-06" }, raw,
      order.map((itemKey, index) => ({ id: itemKey, itemKey, sortOrder: index * 10 })), [], new Map());
    observe("teaching", view.items
      .filter(({ heading }) => ["Speaker", "Testimonies", "Primary Program"].includes(heading))
      .map(({ heading, detail }) => detail ?? heading));
  },
  check: (_input, trace, expected) => differs("teaching", "program order", trace[0]?.value, expected) ?? pass,
});

const publicHymnSlots = [
  { type: "opening_hymn", slot: null, heading: "Opening Hymn", prefix: "" },
  { type: "sacrament_hymn", slot: null, heading: "Administration of the Sacrament", prefix: "Sacrament Hymn: " },
  { type: "intermediate_hymn", slot: "intermediate_hymn", heading: "Intermediate Hymn", prefix: "" },
  { type: "closing_hymn", slot: null, heading: "Closing Hymn", prefix: "" },
] as const;

oracleProperty({
  id: "public-program-hymn-links",
  owns: ["lib/data/public-program-data.ts#assembleView"],
  law: {
    statement: "A hymn on the public program shows the saved hymn number and title, and links to its Music Reference page when there is a link on file.",
    authority: "The public program hymn link request from November 5, 2026, recorded alongside PublicOrderItem, and migration 101.",
    limits: "Covers all four hymn positions after music rows have been loaded. The link can be absent from Music Reference.",
  },
  histories: publicHymnSlots.flatMap((hymn) => [false, true].map((hasLink) => ({ hymn, hasLink }))),
  model: ({ hymn, hasLink }) => [{
    heading: hymn.heading,
    detail: `${hymn.prefix}71 Hymn for the ward`,
    url: hasLink ? "https://example.test/hymns/71" : null,
  }],
  driver: ({ hymn, hasLink }, observe) => {
    const raw: RawSacramentData = {
      specialFormat: "standard", assignments: [], adults: [], youth: [],
      music: [{
        id: "hymn", type: hymn.type, slot: hymn.slot, hymn_number: "71", piece_name: "Hymn for the ward",
        individual_id: null, group_name: null, accompanist_id: null,
      }],
      rabnm: [], rabnmPeopleByRabnmId: new Map(), nameById: new Map(),
    };
    const index = [
      { songbook: "hymnal_1985", number: "72", title: "Another hymn", url: "https://example.test/hymns/72" },
      { songbook: "hymnal_1985", number: "71", title: "Hymn for the ward", url: hasLink ? "https://example.test/hymns/71" : null },
    ];
    const order = hymn.slot ? [{ id: "program-hymn", itemKey: hymn.slot, sortOrder: 10 }] : [];
    const view = assembleView({ title: "Sacrament Meeting", date: "2026-12-06" }, raw, order, index, new Map());
    observe("hymns", view.items.filter(({ heading }) => heading === hymn.heading));
  },
  check: (_input, trace, expected) => differs("hymns", "public hymn details and link", trace[0]?.value, expected) ?? pass,
});

const roleFixtures = [
  { heading: "Presiding", role: "presiding", optional: false },
  { heading: "Conducting", role: "conducting", optional: false },
  { heading: "Opening Prayer", role: "opening_prayer", optional: false },
  { heading: "Chorister", role: "chorister", optional: true },
  { heading: "Organist", role: "organist", optional: true },
  { heading: "Closing Prayer", role: "closing_prayer", optional: false },
];

const roleDetails = {
  empty: null,
  unavailable: null,
  member: "Taylor Example",
  titled: "Bishop Example",
  guest: "Avery Guest",
} as const;

oracleProperty({
  id: "public-program-assigned-roles",
  owns: ["lib/data/public-program-data.ts#assembleView"],
  law: {
    statement: "The public program displays the assigned person's name, using title and last name when a title applies. The optional music roles appear only if they have a name to show.",
    authority: "The October 21, 2026 title display request in person-display-data.ts, and the public Sacrament program layout.",
    limits: "Checks name presentation after the server resolves public person names and title prefixes.",
  },
  histories: roleFixtures.flatMap((role) =>
    (["empty", "unavailable", "member", "titled", "guest"] as const).map((kind) => ({ role, kind }))),
  model: ({ role, kind }) => role.optional && roleDetails[kind] === null
    ? [] : [{ heading: role.heading, detail: roleDetails[kind] }],
  driver: ({ role, kind }, observe) => {
    const hasName = kind === "member" || kind === "titled";
    const raw: RawSacramentData = {
      specialFormat: "standard", adults: [], youth: [], music: [], rabnm: [], rabnmPeopleByRabnmId: new Map(),
      assignments: kind === "empty" ? [] : [{
        role: role.role,
        assigned_to_id: kind === "guest" ? null : "member",
        guest_name: kind === "guest" ? "Avery Guest" : null,
      }],
      nameById: new Map(hasName ? [["member", "Taylor Example"]] : []),
    };
    const prefixes = new Map(kind === "titled" ? [[`${role.role}::member`, "Bishop"]] : []);
    const view = assembleView({ title: "Sacrament Meeting", date: "2026-12-06" }, raw, [], [], prefixes);
    observe("assignment", view.items.filter(({ heading }) => heading === role.heading));
  },
  check: (_input, trace, expected) => differs("assignment", "public role display", trace[0]?.value, expected) ?? pass,
});

oracleProperty({
  id: "public-program-baby-blessings",
  owns: ["lib/data/public-program-data.ts#assembleView"],
  law: {
    statement: "Ward Business appears on the public program when there are baby blessings. Each blessing shows its linked children's names and any saved detail.",
    authority: "The October 30, 2026 Ward Business request recorded in public-program-data.ts.",
    limits: "The server filters Ward Business rows to baby blessings before assembly. This law checks rendering after that filter.",
  },
  histories: [
    { blessings: [], expected: [] },
    { blessings: [{ names: [], detail: null }], expected: [null] },
    { blessings: [{ names: [], detail: "Family visiting" }], expected: ["Family visiting"] },
    { blessings: [{ names: ["Avery Example", null, "Jordan Example"], detail: null }], expected: ["Avery Example, Jordan Example"] },
    {
      blessings: [{ names: ["Avery Example"], detail: "Family visiting" }, { names: ["Jordan Example"], detail: null }],
      expected: ["Avery Example \u2014 Family visiting", "Jordan Example"],
    },
  ],
  model: ({ expected }) => expected.length === 0 ? [] : [
    { heading: "Ward Business", detail: null },
    ...expected.map((detail) => ({ heading: "Naming and Blessing of Children", detail })),
  ],
  driver: ({ blessings }, observe) => {
    const raw: RawSacramentData = {
      specialFormat: "standard", assignments: [], adults: [], youth: [], music: [],
      rabnm: [], rabnmPeopleByRabnmId: new Map(), nameById: new Map(),
    };
    blessings.forEach(({ names, detail }, index) => {
      const id = `blessing-${index}`;
      raw.rabnm.push({ id, detail });
      if (names.length === 0) return;
      raw.rabnmPeopleByRabnmId.set(id, names.map((name, position) => {
        const personId = `${id}-child-${position}`;
        if (name !== null) raw.nameById.set(personId, name);
        return personId;
      }));
    });
    const view = assembleView({ title: "Sacrament Meeting", date: "2026-12-06" }, raw, [], [], new Map());
    observe("ward business", view.items.filter(({ heading }) =>
      heading === "Ward Business" || heading === "Naming and Blessing of Children"));
  },
  check: (_input, trace, expected) => differs("ward business", "public blessings", trace[0]?.value, expected) ?? pass,
});
