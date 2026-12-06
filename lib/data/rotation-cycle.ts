// The caller resolves members and orders meeting dates before starting a bulk fill.
export function planRotationCycle(meetingIds: readonly string[], memberIds: readonly string[], role: string) {
  return {
    assignments: meetingIds.map((meetingId, index) => ({
      meeting_id: meetingId,
      role,
      person_id: memberIds[index % memberIds.length],
    })),
    nextIndex: meetingIds.length % memberIds.length,
  };
}
