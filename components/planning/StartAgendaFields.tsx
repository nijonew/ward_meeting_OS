import type { ReactNode } from "react";
import type { AgendaRow } from "@/lib/data/agenda-rows";
import type { PersonOption } from "@/lib/data/people";
import { PersonOrGuestField } from "@/components/planning/PersonOrGuestField";

const inputClass = "w-full rounded border border-rule bg-surface px-2 py-2";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="flex flex-col gap-1 text-sm">{label}{children}</label>;
}

function TextField({ label, name, value }: { label: string; name: string; value: string }) {
  return <Field label={label}><input className={inputClass} name={name} defaultValue={value} /></Field>;
}

function PersonField({ label, name, value, people }: { label: string; name: string; value: string; people: PersonOption[] }) {
  return (
    <Field label={label}>
      <select className={inputClass} name={name} defaultValue={value}>
        <option value="">Choose a person</option>
        {value && !people.some(({ id }) => id === value) && <option value={value}>Current assignment</option>}
        {people.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
    </Field>
  );
}

export function StartAgendaFields({ rows, people }: { rows: AgendaRow[]; people: PersonOption[] }) {
  return <div className="grid w-full gap-4">{rows.map((row) => <AgendaField key={row.id} row={row} people={people} />)}</div>;
}

function AgendaField({ row, people }: { row: AgendaRow; people: PersonOption[] }) {
  switch (row.kind) {
    case "section":
      return <h3 className="font-semibold">{row.label}</h3>;
    case "banner":
      return <p>{row.label}</p>;
    case "person":
      return <PersonField label={row.label} name={row.field} value={row.value} people={row.eligiblePeople} />;
    case "text":
      return <TextField label={row.label} name={row.field} value={row.value} />;
    case "person_text":
      return <fieldset className="grid gap-2">
        <legend>{row.label}</legend>
        <PersonField label="Assigned person" name={row.personField} value={row.personValue} people={people} />
        <TextField label="Notes" name={row.textField} value={row.textValue} />
      </fieldset>;
    case "speaker":
      return <fieldset className="grid gap-2">
        <legend>{row.label}</legend>
        <PersonField label="Assigned person" name={row.personField} value={row.personValue} people={people} />
        <TextField label="Guest" name={row.guestField} value={row.guestValue} />
        <TextField label="Topic" name={row.topicField} value={row.topicValue} />
      </fieldset>;
    case "music":
      return <fieldset className="grid gap-2">
        <legend>{row.label}</legend>
        <TextField label="Hymn number" name={row.numberField} value={row.numberValue} />
        <TextField label="Title" name={row.titleField} value={row.titleValue} />
        {row.showPerformer && <TextField label="Performer" name={row.performerField} value={row.performerValue} />}
      </fieldset>;
    case "recognize_music":
      return <fieldset className="grid gap-2">
        <legend>{row.label}</legend>
        <PersonOrGuestField label="Chorister" personField={row.choristerPersonField} guestField={row.choristerGuestField}
          personValue={row.choristerValue} guestValue={row.choristerGuestValue} people={row.choristerEligible} />
        <PersonOrGuestField label="Organist" personField={row.organistPersonField} guestField={row.organistGuestField}
          personValue={row.organistValue} guestValue={row.organistGuestValue} people={row.organistEligible} />
      </fieldset>;
    case "stake_business":
      return <fieldset className="grid gap-2">
        <legend>{row.label}</legend>
        <input type="hidden" name={row.toggleField} value="" />
        {/* Not a `Field`: that wrapper is `flex flex-col`, so it puts the label
            above a full-width control. Correct for a text input or a select,
            wrong for a checkbox -- it left the box sitting alone on its own
            line under the label. Checkboxes in this app go beside their label
            (`inline-flex items-center gap-2`), and `flex-shrink-0` keeps the
            box at its real 1rem rather than letting a long label squeeze it. */}
        <label className="inline-flex w-fit items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 flex-shrink-0 rounded border-rule"
            name={row.toggleField} defaultChecked={row.hasStakeBusiness} />
          Include stake business
        </label>
        <TextField label="Announcer" name={row.announcerField} value={row.announcerValue} />
      </fieldset>;
    default:
      return null;
  }
}
