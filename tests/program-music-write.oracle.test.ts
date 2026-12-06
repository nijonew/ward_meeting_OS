import { createClient } from "@supabase/supabase-js";
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import { appendProgramItem, editProgramItems } from "../lib/data/program-item-write";
import { writeProgramMusic, type ProgramMusicType } from "../lib/data/program-music-write";

oracleProperty({
  id: "program-music-save",
  owns: ["lib/data/program-music-write.ts#writeProgramMusic"],
  law: {
    statement: "A song save writes only to its meeting and slot, records a performer only for a musical number, and stops when the lookup fails.",
    authority: "Teaching program music is stored by meeting and slot.",
    limits: "Checks the database requests with a Supabase fixture, without a live database.",
  },
  histories: ["missing", "existing", "read-error"].flatMap((stored) =>
    (["musical_number", "intermediate_hymn"] as const).map((type) => ({ stored, type })),
  ),
  model: ({ stored, type }) => {
    if (stored === "read-error") return { failed: true, write: null };
    const fields = {
      hymn_number: "C4", piece_name: "Fixture title",
      ...(type === "musical_number" ? { group_name: "Fixture group", accompanist_id: "fixture-accompanist" } : {}),
    };
    const slot = `${type}_1`;
    return {
      failed: false,
      write: stored === "existing"
        ? { method: "PATCH", meeting: "eq.fixture-meeting", slot: `eq.${slot}`, id: "eq.existing", fields }
        : { method: "POST", meeting: null, slot: null, id: null, fields: {
          ...fields, meeting_id: "fixture-meeting", type, slot, status: "published", submitted_by: "fixture-user",
        } },
    };
  },
  driver: async ({ stored, type }: { stored: string; type: ProgramMusicType }, observe) => {
    let write = null;
    const supabase = createClient("http://127.0.0.1:6543", "fixture-key", {
      auth: { persistSession: false },
      global: {
        fetch: async (input, options) => {
          const url = new URL(String(input));
          if (options?.method === "GET") {
            if (stored === "read-error") return Response.json({ message: "Fixture read error" }, { status: 500 });
            return Response.json(stored === "existing" ? [{ id: "existing" }] : []);
          }
          write = {
            method: options?.method,
            meeting: url.searchParams.get("meeting_id"),
            slot: url.searchParams.get("slot"),
            id: url.searchParams.get("id"),
            fields: JSON.parse(String(options?.body)),
          };
          return new Response(null, { status: 204 });
        },
      },
    });
    const result = await writeProgramMusic(supabase, "fixture-meeting", "fixture-user", type, `${type}_1`, {
      hymnNumber: "C4", pieceName: "Fixture title", performer: "Fixture group", accompanistId: "fixture-accompanist",
    });
    observe("save", { failed: Boolean(result.error), write });
  },
  check: (_history, trace, expected) => differs("save", "scoped music write", trace[0]?.value, expected) ?? pass,
});

oracleProperty({
  id: "teaching-program-edit-requests",
  owns: ["lib/data/program-item-write.ts#editProgramItems", "lib/data/program-item-write.ts#appendProgramItem"],
  law: {
    statement: "Each valid edit calls the atomic program function with its meeting, operation, and complete edit input. Invalid additions send no request.",
    authority: "The teaching program edits use migration 122 and preserve meeting scope.",
    limits: "The fixture checks the client contract. The SQL test checks ordering, locking rules, and permission decisions in PostgreSQL.",
  },
  histories: [
    { operation: "append", item: "testimony", error: null },
    { operation: "append", item: "intermediate_hymn", error: "23505" },
    { operation: "append", item: "unexpected_item", error: null },
    { operation: "remove", item: "item-1", error: "P0002" },
    { operation: "reorder", item: "", error: "40001" },
    { operation: "reorder", item: "", error: null },
    { operation: "remove", item: "item-2", error: "42501" },
  ] as const,
  model: ({ operation, item, error }) => {
    if (item === "unexpected_item") return { request: null, outcome: "Choose a valid program item." };
    const required = {
      append: { p_item_key: item },
      remove: { p_item_id: item },
      reorder: { p_expected_order: ["item-1", "item-2"], p_new_order: ["item-2", "item-1"] },
    };
    const outcome = !error ? "saved"
      : error === "42501" ? "Could not save the teaching program."
        : "The teaching program changed. Reload it and try again.";
    return {
      request: {
        path: "/rest/v1/rpc/edit_sacrament_program",
        payload: { p_meeting_id: "fixture-meeting", p_operation: operation, ...required[operation] },
      },
      outcome,
    };
  },
  driver: async ({ operation, item, error }, observe) => {
    let request = null;
    const supabase = createClient("http://127.0.0.1:6543", "fixture-key", {
      auth: { persistSession: false },
      global: {
        fetch: async (input, options) => {
          request = { path: new URL(String(input)).pathname, payload: JSON.parse(String(options?.body)) };
          return error ? Response.json({ code: error }, { status: 400 }) : new Response(null, { status: 204 });
        },
      },
    });
    const result = operation === "append" ? await appendProgramItem(supabase, "fixture-meeting", item)
      : await editProgramItems(supabase, "fixture-meeting", operation === "remove"
        ? { operation, itemId: item }
        : { operation, expectedOrder: ["item-1", "item-2"], newOrder: ["item-2", "item-1"] });
    observe("edit", { request, outcome: result.error ?? "saved" });
  },
  check: (_history, trace, expected) => differs("edit", "atomic edit request", trace[0]?.value, expected) ?? pass,
});
