import { createClient } from "@supabase/supabase-js";
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import { appendProgramItem } from "../lib/data/program-item-write";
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
  id: "teaching-program-append",
  owns: ["lib/data/program-item-write.ts#appendProgramItem"],
  law: {
    statement: "A valid item is appended after the current items. A repeatable hymn gets an unused slot. An invalid item or failed read results in no write.",
    authority: "The teaching-program editor preserves ordered items and unique meeting-item keys.",
    limits: "Checks requests for empty and populated programs. It does not model simultaneous database writers.",
  },
  histories: [
    { item: "testimony", existing: false, failure: false, order: 10, key: "testimony" },
    { item: "speaker_1", existing: true, failure: false, order: 90, key: "speaker_1" },
    { item: "intermediate_hymn", existing: true, failure: false, order: 90, key: "intermediate_hymn_5" },
    { item: "unexpected_item", existing: true, failure: false, order: 0, key: null },
    { item: "speaker_1", existing: true, failure: true, order: 0, key: null },
  ],
  model: ({ key, order }) => key ? { meeting_id: "fixture-meeting", item_key: key, sort_order: order } : null,
  driver: async ({ item, existing, failure }, observe) => {
    let payload = null;
    const supabase = createClient("http://127.0.0.1:6543", "fixture-key", {
      auth: { persistSession: false },
      global: {
        fetch: async (_input, options) => {
          if (options?.method === "GET") {
            if (failure) return Response.json({ message: "Fixture read error" }, { status: 500 });
            return Response.json(existing ? [
              { item_key: "intermediate_hymn_2", sort_order: 80 },
              { item_key: "intermediate_hymn_4", sort_order: 50 },
            ] : []);
          }
          payload = JSON.parse(String(options?.body));
          return new Response(null, { status: 204 });
        },
      },
    });
    await appendProgramItem(supabase, "fixture-meeting", item);
    observe("append", payload);
  },
  check: (_history, trace, expected) => differs("append", "append item", trace[0]?.value, expected) ?? pass,
});
