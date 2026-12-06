import { createClient } from "@supabase/supabase-js";
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import { writeAgendaGrid } from "../lib/data/agenda-grid-write";

oracleProperty({
  id: "agenda-planning-checkbox-write",
  owns: ["lib/data/agenda-grid-write.ts#writeAgendaGrid"],
  law: {
    statement: "A submitted checkbox stores its final value, skips unchanged values, and leaves unrelated planning columns alone.",
    authority: "Save All Changes only writes submitted agenda fields and checkbox controls submit a hidden value followed by any checked value.",
    limits: "Checks the planning patch request only, using a Supabase response fixture.",
  },
  histories: [true, false].flatMap((stored) =>
    [true, false].flatMap((checked) => [true, false].flatMap((submitted) =>
      [null, true, false].flatMap((publicChoice) =>
        [true, false].map((publicStored) => ({ stored, checked, submitted, publicChoice, publicStored })))),
    ),
  ),
  model: ({ stored, checked, submitted, publicChoice, publicStored }) => {
    const edits = [
      ...(submitted && stored !== checked ? [["has_stake_business", checked]] : []),
      ...(publicChoice !== null && publicChoice !== publicStored ? [["ready_for_public", publicChoice]] : []),
    ];
    return edits.length ? [{ meeting_id: "fixture-meeting", ...Object.fromEntries(edits) }] : [];
  },
  driver: async ({ stored, checked, submitted, publicChoice, publicStored }, observe) => {
    const writes: unknown[] = [];
    const supabase = createClient("http://127.0.0.1:6543", "fixture-key", {
      auth: { persistSession: false },
      global: {
        fetch: async (_input, options) => {
          if (options?.method === "GET") return Response.json([{ has_stake_business: stored, ready_for_public: publicStored }]);
          const { updated_at, ...fields } = JSON.parse(String(options?.body));
          if (typeof updated_at !== "string") throw new Error("Missing timestamp.");
          writes.push(fields);
          return new Response(null, { status: 204 });
        },
      },
    });
    const form = new FormData();
    if (submitted) {
      form.append("planning::has_stake_business", "");
      if (checked) form.append("planning::has_stake_business", "on");
    }
    if (publicChoice !== null) {
      form.append("planning::ready_for_public", "");
      if (publicChoice) form.append("planning::ready_for_public", "on");
    }
    form.append("planning::hidden_notes", "Outside this form");
    const result = await writeAgendaGrid(supabase, "fixture-meeting", "fixture-user", form,
      async () => new Map(), new Map());
    observe("writes", result.error ? { error: result.error, writes } : writes);
  },
  check: (_input, trace, expected) => differs("writes", "agenda checkbox patch", trace[0]?.value, expected) ?? pass,
});

oracleProperty({
  id: "agenda-note-field-patch",
  owns: ["lib/data/agenda-grid-write.ts#writeAgendaGrid"],
  law: {
    statement: "Saving one part of an agenda note leaves the other part intact. A blank submitted value clears only that part.",
    authority: "The agenda writer preserves fields that were omitted from a save.",
    limits: "Checks the agenda writer request using a Supabase fixture. PostgreSQL tests separately verify storage behavior.",
  },
  histories: ["person", "text"].flatMap((field) => [true, false].map((clear) => ({ field, clear }))),
  model: ({ field, clear }) => ({
    person_id: field === "person" ? (clear ? null : "new-person") : "existing-person",
    text_value: field === "text" ? (clear ? null : "new note") : "existing note",
  }),
  driver: async ({ field, clear }, observe) => {
    let saved: { person_id: string | null; text_value: string | null } = {
      person_id: "existing-person", text_value: "existing note",
    };
    const supabase = createClient("http://127.0.0.1:6543", "fixture-key", {
      auth: { persistSession: false },
      global: {
        fetch: async (request, options) => {
          if (options?.method === "GET") return Response.json([{ element_key: "devotional", ...saved }]);
          if (options?.method === "DELETE") {
            saved = { person_id: null, text_value: null };
            return new Response(null, { status: 204 });
          }
          const body = JSON.parse(String(options?.body));
          if (String(request).endsWith("/rpc/patch_sacrament_agenda_notes")) {
            const [{ person_id, text_value }] = body.p_changes;
            if (person_id !== undefined) saved.person_id = person_id;
            if (text_value !== undefined) saved.text_value = text_value;
          } else {
            saved = { person_id: body.person_id, text_value: body.text_value };
          }
          return new Response(null, { status: 204 });
        },
      },
    });
    const form = new FormData();
    form.set(`note::devotional::${field}`, clear ? "" : field === "person" ? "new-person" : "new note");
    const result = await writeAgendaGrid(supabase, "fixture-meeting", "fixture-user", form, async () => new Map(), new Map());
    observe("note", result.error ?? saved);
  },
  check: (_input, trace, expected) => differs("note", "saved agenda note", trace[0]?.value, expected) ?? pass,
});

oracleProperty({
  id: "agenda-role-write-rollback",
  owns: ["lib/data/agenda-grid-write.ts#writeAgendaGrid"],
  law: {
    statement: "If replacing a role assignment fails, the existing assignment remains in place. A concurrent edit is reported as a conflict.",
    authority: "Saving an agenda assignment updates that assignment as one operation.",
    limits: "Checks the agenda writer request with a Supabase fixture. The database transaction has a separate PostgreSQL regression test.",
  },
  histories: ["opening_prayer", "closing_prayer"].flatMap((role) => ["failure", "conflict", "success", "changed-before-write"].map((outcome) => ({ role, outcome }))),
  model: ({ outcome }) => ({
    person: outcome === "success" ? "replacement-person" : outcome === "changed-before-write" ? "newer-person" : "existing-person",
    rejected: outcome !== "success",
    conflict: outcome === "conflict" || outcome === "changed-before-write",
  }),
  driver: async ({ role, outcome }, observe) => {
    let person: string | null = outcome === "changed-before-write" ? "newer-person" : "existing-person";
    const failedWrite = () => Response.json({ code: outcome === "conflict" ? "40001" : "23503", message: "Assignment could not be saved." }, { status: 409 });
    const supabase = createClient("http://127.0.0.1:6543", "fixture-key", {
      auth: { persistSession: false },
      global: {
        fetch: async (request, options) => {
          if (options?.method === "GET") return Response.json([{ role, assigned_to_id: person, guest_name: null }]);
          if (options?.method === "DELETE") {
            person = null;
          } else if (outcome === "conflict" || outcome === "failure") {
            return failedWrite();
          } else {
            const body = JSON.parse(String(options?.body));
            person = String(request).endsWith("/rpc/save_sacrament_agenda_roles")
              ? body.p_changes[0].assigned_to_id : body.assigned_to_id;
          }
          return new Response(null, { status: 204 });
        },
      },
    });
    const form = new FormData();
    form.set(`role::${role}`, "replacement-person");
    const result = await writeAgendaGrid(supabase, "fixture-meeting", "fixture-user", form, async () => new Map(), new Map([[`role::${role}`, "existing-person"]]));
    observe("role", { person, rejected: Boolean(result.error), conflict: result.conflict === true });
  },
  check: (_input, trace, expected) => differs("role", "saved assignment", trace[0]?.value, expected) ?? pass,
});

oracleProperty({
  id: "agenda-hymn-field-patch",
  owns: ["lib/data/agenda-grid-write.ts#writeAgendaGrid"],
  law: {
    statement: "Editing one hymn field preserves the other saved fields, including changes saved after the read.",
    authority: "An agenda patch changes the submitted fields and leaves omitted fields alone.",
    limits: "Uses an existing singleton hymn and a PostgREST fixture.",
  },
  histories: [
    { field: "number", value: "C20", expected: { hymn_number: "C20", piece_name: "Saved title" } },
    { field: "title", value: "New title", expected: { hymn_number: "42", piece_name: "New title" } },
    { field: "number", value: "", expected: { hymn_number: null, piece_name: "Saved title" } },
  ].flatMap((edit) => [false, true].map((concurrent) => ({ ...edit, concurrent }))),
  model: ({ field, expected, concurrent }) => ({
    hymn_number: concurrent && field === "title" ? "99" : expected.hymn_number,
    piece_name: concurrent && field === "number" ? "Newer saved title" : expected.piece_name,
  }),
  driver: async ({ field, value, concurrent }, observe) => {
    let row: { hymn_number: string | null; piece_name: string | null } = { hymn_number: "42", piece_name: "Saved title" };
    const supabase = createClient("http://127.0.0.1:6543", "fixture-key", {
      auth: { persistSession: false },
      global: {
        fetch: async (_request, options) => {
          if (options?.method === "GET") return Response.json([{ id: "hymn", type: "opening_hymn", slot: null, group_name: null, ...row }]);
          if (options?.method === "DELETE") row = { hymn_number: null, piece_name: null };
          if (options?.method === "PATCH") {
            if (concurrent && field === "title") row.hymn_number = "99";
            if (concurrent && field === "number") row.piece_name = "Newer saved title";
            const { hymn_number = row.hymn_number, piece_name = row.piece_name } = JSON.parse(String(options.body));
            row = { hymn_number, piece_name };
          }
          return new Response(null, { status: 204 });
        },
      },
    });
    const form = new FormData();
    form.set(`music::opening_hymn::-::${field}`, value);
    const result = await writeAgendaGrid(supabase, "fixture-meeting", "fixture-user", form, async () => new Map([["C20", "Looked-up title"]]), new Map());
    observe("hymn", result.error ?? row);
  },
  check: (_input, trace, expected) => differs("hymn", "saved hymn", trace[0]?.value, expected) ?? pass,
});

oracleProperty({
  id: "agenda-speaker-topic-patch",
  owns: ["lib/data/agenda-grid-write.ts#writeAgendaGrid"],
  law: {
    statement: "An agenda edit to a speaker's topic keeps the assigned speaker, and changing the speaker keeps the topic.",
    authority: "The agenda treats the speaker identity and the topic as separately editable information.",
    limits: "Uses existing adult and youth speaker rows in a PostgREST fixture.",
  },
  histories: ["adults", "youth"].flatMap((variant) =>
    ["person", "guest"].flatMap((identity) => ["change-topic", "clear-topic", "change-speaker"].map((edit) => ({ variant, identity, edit }))),
  ),
  model: ({ identity, edit }) => ({
    speaker_id: edit === "change-speaker" ? "replacement-person" : identity === "person" ? "saved-person" : null,
    guest_speaker_name: edit !== "change-speaker" && identity === "guest" ? "Saved guest" : null,
    topic: edit === "change-topic" ? "New topic" : edit === "clear-topic" ? null : "Saved topic",
  }),
  driver: async ({ variant, identity, edit }, observe) => {
    const slot = variant === "youth" ? "youth_speaker_1" : "speaker_1";
    let saved = {
      speaker_id: identity === "person" ? "saved-person" : null,
      guest_speaker_name: identity === "guest" ? "Saved guest" : null,
      topic: "Saved topic" as string | null,
    };
    const supabase = createClient("http://127.0.0.1:6543", "fixture-key", {
      auth: { persistSession: false },
      global: {
        fetch: async (request, options) => {
          if (new URL(String(request)).pathname !== `/rest/v1/sacrament_speakers_${variant}`) {
            return Response.json({ message: "Unexpected speaker table." }, { status: 400 });
          }
          if (options?.method === "GET") return Response.json([{ id: "fixture-speaker", slot, ...saved }]);
          if (options?.method === "PATCH") saved = { ...saved, ...JSON.parse(String(options.body)) };
          if (options?.method === "DELETE") saved = { speaker_id: null, guest_speaker_name: null, topic: null };
          return new Response(null, { status: 204 });
        },
      },
    });
    const form = new FormData();
    const field = `speaker::${variant}::${slot}`;
    if (edit === "change-speaker") {
      form.set(`${field}::person`, "replacement-person");
      form.set(`${field}::guest`, "");
    } else {
      form.set(`${field}::topic`, edit === "change-topic" ? "New topic" : "");
    }
    const result = await writeAgendaGrid(supabase, "fixture-meeting", "fixture-user", form, async () => new Map(), new Map());
    observe("speaker", result.error ?? saved);
  },
  check: (_input, trace, expected) => differs("speaker", "saved speaker", trace[0]?.value, expected) ?? pass,
});
