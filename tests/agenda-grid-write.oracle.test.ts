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
    [true, false].flatMap((checked) => [true, false].map((submitted) => ({ stored, checked, submitted }))),
  ),
  model: ({ stored, checked, submitted }) => stored === checked || !submitted
    ? [] : [{ meeting_id: "fixture-meeting", has_stake_business: checked }],
  driver: async ({ stored, checked, submitted }, observe) => {
    const writes: unknown[] = [];
    const supabase = createClient("http://127.0.0.1:6543", "fixture-key", {
      auth: { persistSession: false },
      global: {
        fetch: async (_input, options) => {
          if (options?.method === "GET") return Response.json([{ has_stake_business: stored }]);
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
    form.append("planning::hidden_notes", "Outside this form");
    const result = await writeAgendaGrid(supabase, "fixture-meeting", "sacrament_assignments", "fixture-user", form,
      async () => new Map());
    observe("writes", result.error ? { error: result.error, writes } : writes);
  },
  check: (_input, trace, expected) => differs("writes", "agenda checkbox patch", trace[0]?.value, expected) ?? pass,
});
