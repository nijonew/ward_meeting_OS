import { createClient } from "@supabase/supabase-js";
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import { writeProgramSpeaker } from "../lib/data/program-speaker-write";

oracleProperty({
  id: "program-speaker-save",
  owns: ["lib/data/program-speaker-write.ts#writeProgramSpeaker"],
  law: {
    statement: "Saving a speaker writes to the requested meeting and slot only, confirms a filled assignment, and never writes if the existing slot search fails.",
    authority: "Sacrament speakers share one row per meeting and slot with conducting and publication.",
    limits: "Checks requests sent by the real Supabase client against a fixture. Concurrent writes and database policies need a real database test.",
  },
  histories: ["missing", "existing", "read-error"].flatMap((stored) =>
    ["person", "guest", "empty"].map((input) => ({ stored, input })),
  ),
  model: ({ stored, input }) => {
    if (stored === "read-error") return { failed: true, write: null };
    const fields = {
      speaker_id: input === "person" ? "fixture-person" : null,
      guest_speaker_name: input === "guest" ? "Fixture Guest" : null,
      confirmed: input !== "empty",
    };
    return {
      failed: false,
      write: stored === "existing"
        ? { method: "PATCH", meeting: "eq.fixture-meeting", slot: "eq.speaker_1", id: "eq.existing", fields }
        : { method: "POST", meeting: null, slot: null, id: null, fields: {
          ...fields, meeting_id: "fixture-meeting", slot: "speaker_1",
        } },
    };
  },
  driver: async ({ stored, input }, observe) => {
    let write = null;
    const supabase = createClient("http://127.0.0.1:6543", "fixture-key", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: async (input, options) => {
          const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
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
    const result = await writeProgramSpeaker(supabase, "fixture-meeting", "sacrament_speakers_adults",
      "speaker_1", input === "person" ? "fixture-person" : null, input === "empty" ? null : "Fixture Guest");
    observe("save", { failed: Boolean(result.error), write });
  },
  check: (_history, trace, expected) => differs("save", "scoped speaker write", trace[0]?.value, expected) ?? pass,
});
