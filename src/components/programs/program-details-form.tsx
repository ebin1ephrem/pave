import { useId, useRef, useState, type FormEvent } from "react";
import { Notice } from "@/components/patterns/notice";
import { Button } from "@/components/ui/button";
import { Hint, Input, Label } from "@/components/ui/input";
import { updateProgramDetails, type ProgramRow } from "@/ops/api";
import {
  checkProgramDetails,
  DETAILS_FIELDS,
  detailsFormFrom,
  formatIsoDate,
  isIsoDate,
  MAX_PROGRAM_NAME,
  parseSectorTags,
  type DetailsErrors,
  type DetailsField,
  type ProgramDetailsForm,
} from "@/ops/programs";

type Save = typeof updateProgramDetails;

/** The message under a field, tied to it with aria-describedby. */
function FieldError({ id, text }: { id: string; text?: string }) {
  return text ? <p id={id} className="mt-1.5 text-[12.5px] text-danger">{text}</p> : null;
}

/**
 * The customer admin's edit of one of their programs: name, start and end date, and sector tags.
 * Status, organisation and delete are not here: only the Merstra admin changes those.
 */
export function ProgramDetailsEdit({
  program,
  onSaved,
  save = updateProgramDetails,
  initialOpen = false,
}: {
  program: ProgramRow;
  onSaved: () => void;
  /** For tests: the call made on Save. */
  save?: Save;
  /** For tests: render the form already open. */
  initialOpen?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(initialOpen);
  const [form, setForm] = useState<ProgramDetailsForm>(() => detailsFormFrom(program));
  const [errors, setErrors] = useState<DetailsErrors>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const refs = useRef<Partial<Record<DetailsField, HTMLInputElement | null>>>({});
  const openButton = useRef<HTMLButtonElement>(null);

  const bind = (field: DetailsField) => ({
    id: `${id}-${field}`,
    ref: (el: HTMLInputElement | null) => void (refs.current[field] = el),
    "aria-invalid": errors[field] ? true : undefined,
    "aria-describedby": errors[field] ? `${id}-${field}-error` : undefined,
  });
  const set = (field: keyof ProgramDetailsForm, value: string) => {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors(({ [field as DetailsField]: _gone, ...rest }) => rest);
  };
  const close = () => {
    setOpen(false);
    setErrors({});
    setForm(detailsFormFrom(program));
    setTimeout(() => openButton.current?.focus(), 0);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const found = checkProgramDetails(form);
    setErrors(found);
    const first = DETAILS_FIELDS.find((f) => found[f]);
    if (first) {
      setResult(null);
      refs.current[first]?.focus();
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      await save(program.id, { name: form.name, start_date: form.startDate, end_date: form.endDate, sector_tags: parseSectorTags(form.tags) });
      setOpen(false);
      setResult({ tone: "ok", text: "Saved." });
      onSaved();
    } catch (err) {
      setResult({ tone: "error", text: err instanceof Error ? err.message : "Not saved." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 border-t border-line pt-4">
      {open ? (
        <form onSubmit={onSubmit} noValidate className="grid gap-3 sm:grid-cols-2" aria-label={`Edit details of ${program.name}`}>
          <div className="sm:col-span-2">
            <Label htmlFor={`${id}-name`}>Program name</Label>
            <Input className="field-sm" required maxLength={MAX_PROGRAM_NAME} {...bind("name")} value={form.name} onChange={(e) => set("name", e.target.value)} />
            <FieldError id={`${id}-name-error`} text={errors.name} />
          </div>
          <div>
            <Label htmlFor={`${id}-startDate`}>Start date</Label>
            <Input className="field-sm" type="date" required {...bind("startDate")} value={form.startDate} onChange={(e) => set("startDate", e.target.value)} />
            <FieldError id={`${id}-startDate-error`} text={errors.startDate} />
            {isIsoDate(form.startDate) ? <Hint className="mt-1.5">{formatIsoDate(form.startDate)}</Hint> : null}
          </div>
          <div>
            <Label htmlFor={`${id}-endDate`}>End date</Label>
            <Input className="field-sm" type="date" required {...bind("endDate")} value={form.endDate} onChange={(e) => set("endDate", e.target.value)} />
            <FieldError id={`${id}-endDate-error`} text={errors.endDate} />
            {isIsoDate(form.endDate) ? <Hint className="mt-1.5">{formatIsoDate(form.endDate)}</Hint> : null}
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor={`${id}-tags`}>Sector tags</Label>
            <Input id={`${id}-tags`} className="field-sm" placeholder="agritech, medtech" value={form.tags} onChange={(e) => set("tags", e.target.value)} />
            <Hint className="mt-1.5">Separate tags with commas.</Hint>
          </div>
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" size="sm" disabled={busy}>{busy ? "Saving…" : "Save details"}</Button>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={close}>Cancel</Button>
          </div>
        </form>
      ) : (
        <Button ref={openButton} type="button" size="sm" variant="secondary" onClick={() => { setForm(detailsFormFrom(program)); setResult(null); setOpen(true); }}>
          Edit details
        </Button>
      )}
      {result ? <div className="mt-3"><Notice tone={result.tone}>{result.text}</Notice></div> : null}
    </div>
  );
}
