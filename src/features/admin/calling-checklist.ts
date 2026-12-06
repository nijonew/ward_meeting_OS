import type { CallingChange } from "./people-admin.shared";

export function recordCallingChange(
  personId: string,
  calling: { id: string; current_holder_id: string | null },
  checked: boolean,
  previous?: CallingChange,
): CallingChange | null {
  if (checked === (calling.current_holder_id === personId)) return null;
  return {
    id: calling.id,
    assign: checked,
    expected_holder_id: previous ? previous.expected_holder_id : calling.current_holder_id,
  };
}
