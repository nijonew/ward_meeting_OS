import type { ReactNode } from "react";
import type { AgendaRow } from "@/lib/data/agenda-rows";
import type { PersonOption } from "@/lib/data/people";
import { PersonOrGuestField } from "@/components/planning/PersonOrGuestField";
import { SuggestField } from "@/components/planning/SuggestField";

const inputClass = "w-full rounded border border-rule bg-surface px-2 py-2";

function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return <label className={`flex flex-col gap-1 text-body ${className ?? ""}`}>{label}{children}</label>;
}

function TextField({ label, name, value, className }: {
  label: string; name: string; value: string; className?: string;
}) {
  return <Field label={label} className={className}><input className={inputClass} name={name} defaultValue={value} /></Field>;
}

/**
 * A person_role slot (presiding, conducting, every prayer). Now the same
 * scroll-and-filter combobox as everywhere else, instead of a native
 * <select> -- with no `guestField`, because these write to
 * `sacrament_assignments`/`bishopric_assignments` through the single
 * `role::<key>` field name and only the former has a guest_name column.
 * Write-in here needs a migration; see the note in StartAgendaFields.
 */
function PersonField({ label, name, value, people }: { label: string; name: string; value: string; people: PersonOption[] }) {
  return <PersonOrGuestField label={label} personField={name} personValue={value} people={people} />;
}

export function StartAgendaFields({ rows, people }: { rows: AgendaRow[]; people: PersonOption[] }) {
  return <div className="grid w-full gap-4">{rows.map((row) => <AgendaField key={row.id} row={row} people={people} />)}</div>;
}

function AgendaField({ row, people }: { row: AgendaRow; people: PersonOption[] }) {
  switch (row.kind) {
    case "section":
      return <h3 className="font-display text-display-s">{row.label}</h3>;
    case "banner":
      return <p>{row.label}</p>;
    case "person":
      return <PersonField label={row.label} name={row.field} value={row.value} people={row.eligiblePeople} />;
    case "text":
      return <TextField label={row.label} name={row.field} value={row.value} />;
    case "person_text":
      return <fieldset className="grid gap-2">
        <legend className="font-body text-mono-label uppercase text-ink-muted">{row.label}</legend>
        <PersonField label="Assigned person" name={row.personField} value={row.personValue} people={people} />
        <TextField label="Notes" name={row.textField} value={row.textValue} />
      </fieldset>;
    case "speaker":
      // One field, not a person picker plus a separate "Guest" box --
      // sacrament_speakers_* already has guest_name, so picking a member
      // and writing in a visitor are the same control (2026-12-09, the
      // user's own request, matching what Chorister/Organist already do).
      return <fieldset className="grid gap-2">
        <legend className="font-body text-mono-label uppercase text-ink-muted">{row.label}</legend>
        <PersonOrGuestField label="Assigned person" personField={row.personField} guestField={row.guestField}
          personValue={row.personValue} guestValue={row.guestValue} people={people} />
        <TextField label="Topic" name={row.topicField} value={row.topicValue} />
      </fieldset>;
    case "music":
      // Number and title on one line, the number deliberately narrow --
      // a hymn number is 1-3 digits (plus the Children's Songbook "C"
      // prefix), so a full-width field for it wasted the row and pushed
      // the title it belongs with onto a line of its own.
      return <fieldset className="grid gap-2">
        <legend className="font-body text-mono-label uppercase text-ink-muted">{row.label}</legend>
        <div className="flex flex-wrap items-end gap-2">
          <TextField label="Hymn number" name={row.numberField} value={row.numberValue} className="w-24 shrink-0" />
          <TextField label="Title" name={row.titleField} value={row.titleValue} className="min-w-0 flex-1" />
        </div>
        {row.showPerformer && <TextField label="Performer" name={row.performerField} value={row.performerValue} />}
      </fieldset>;
    case "recognize_music":
      // Chorister and organist are one thought -- who is handling the
      // music -- so they read better side by side than stacked. Falls
      // back to stacked below `sm`, where two comboboxes in a row would
      // each be too narrow to show a name.
      return <fieldset className="grid gap-2">
        <legend className="font-body text-mono-label uppercase text-ink-muted">{row.label}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <PersonOrGuestField label="Chorister" personField={row.choristerPersonField} guestField={row.choristerGuestField}
            personValue={row.choristerValue} guestValue={row.choristerGuestValue} people={row.choristerEligible} />
          <PersonOrGuestField label="Organist" personField={row.organistPersonField} guestField={row.organistGuestField}
            personValue={row.organistValue} guestValue={row.organistGuestValue} people={row.organistEligible} />
        </div>
      </fieldset>;
    case "stake_business":
      return <fieldset className="grid gap-2">
        <legend className="font-body text-mono-label uppercase text-ink-muted">{row.label}</legend>
        <input type="hidden" name={row.toggleField} value="" />
        {/* Not a `Field`: that wrapper is `flex flex-col`, so it puts the label
            above a full-width control. Correct for a text input or a select,
            wrong for a checkbox -- it left the box sitting alone on its own
            line under the label. Checkboxes in this app go beside their label
            (`inline-flex items-center gap-2`), and `flex-shrink-0` keeps the
            box at its real 1rem rather than letting a long label squeeze it. */}
        <div className="flex flex-wrap items-end gap-3">
          {/* pb-2 lifts the box off the row's baseline so it lines up with
              the middle of the announcer input beside it rather than
              sitting level with that input's bottom edge. */}
          <label className="inline-flex shrink-0 items-center gap-2 pb-2 text-body">
            <input type="checkbox" className="h-4 w-4 flex-shrink-0 rounded border-rule"
              name={row.toggleField} defaultChecked={row.hasStakeBusiness} />
            {/* Not "Include stake business" -- the legend directly above already
                says Stake Business. design.md's Headings: a field label never
                repeats the heading above it. */}
            Include
          </label>
          {/* Keyed on the saved value: SuggestField seeds React state from
              `value` once at mount, and these rows are keyed by row.id, which
              never changes -- so without this the field would keep showing the
              pre-save text after a save revalidated. Same fix already applied
              to the speaker/music fields for this exact reason. */}
          <SuggestField key={row.announcerValue} label="Announcer" name={row.announcerField} value={row.announcerValue}
            options={row.announcerOptions} className="flex min-w-0 flex-1 flex-col gap-1 text-body"
            placeholder="Choose a visiting authority or type a name" />
        </div>
      </fieldset>;
    default:
      return null;
  }
}
