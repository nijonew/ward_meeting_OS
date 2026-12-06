export function collaborativeAccess({ stage, canPlan, canView, hasNotesGrant }: {
  stage: string;
  canPlan: boolean;
  canView: boolean;
  hasNotesGrant: boolean;
}) {
  const canRead = canPlan || (canView && stage !== "template");
  const canEditNotes = canRead && (canPlan || hasNotesGrant);
  return {
    canRead,
    canEditNotes,
    canReadNotes: canRead && (canEditNotes || stage === "archived"),
    canChangeAgendaStatus: canPlan && stage !== "archived",
  };
}
