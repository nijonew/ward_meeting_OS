import { differs, oracleProperty, pass } from "@tanstack/oracles";
import { publicProgramAccess } from "../lib/data/public-program-access";

const today = "2026-12-06";
const dates = ["2026-12-05", today, "2026-12-07"];
const flags = [false, true];

oracleProperty({
  id: "sacrament-program-publish-window",
  owns: ["lib/data/public-program-access.ts#publicProgramAccess"],
  law: {
    statement: "Cancellation takes priority. Planners can preview any other program. Other visitors cannot see archived programs. Same-day public access starts at 6 AM. Early-preview holders can be checked for an exception.",
    authority: "Ward OS public meeting workflow and the Mountain Time publishing cutoff",
    limits: "Checks route policy only. Supabase RLS and preview eligibility queries require integration coverage.",
  },
  histories: {
    enumerated: dates.flatMap((date) =>
      [0, 5, 6, 12, 23].flatMap((hour) =>
        ["template", "planning", "archived"].flatMap((stage) =>
          flags.flatMap((cancelled) =>
            flags.flatMap((canPlan) =>
              flags.map((canPreview) => ({ today, date, hour, stage, cancelled, canPlan, canPreview })),
            ),
          ),
        ),
      ),
    ),
  },
  model: (input) => {
    const active = !input.cancelled && input.stage !== "archived";
    const open = input.date === input.today && [6, 12, 23].includes(input.hour);
    return [
      { matches: input.cancelled, outcome: "cancelled" },
      { matches: !input.cancelled && input.canPlan, outcome: "planner" },
      { matches: active && open, outcome: "public" },
      { matches: active && !open && input.canPreview, outcome: "check-preview" },
    ].find(({ matches }) => matches)?.outcome ?? "unavailable";
  },
  driver: (input, observe) => {
    observe("access", publicProgramAccess(input));
  },
  check: (_input, trace, expected) => differs("access", "publish window", trace[0]?.value, expected) ?? pass,
});
