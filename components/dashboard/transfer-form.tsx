"use client";

import type { FormEvent } from "react";

import { Field, FormActions, FormGrid, Hint, full } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useBackendAction } from "@/hooks/use-backend";
import { transferPregnancy } from "@/lib/actions/pregnancies";
import type { HealthFacility, Pregnancy } from "@/lib/api/types";
import { todayISO } from "@/lib/format";

/** Continúa en este EE.SS. la atención de una gestante registrada en otro. */
export function TransferForm({
  facilities,
  onClose,
  onSaved,
}: {
  facilities: HealthFacility[];
  onClose: () => void;
  onSaved: (saved: Pregnancy) => void;
}) {
  const { run, pending } = useBackendAction();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const result = await run(
      transferPregnancy({
        dni: String(form.get("dni") ?? "").trim(),
        birth_date: String(form.get("birth_date") ?? ""),
        health_facility_id: String(form.get("health_facility_id") ?? "") || undefined,
      }),
    );
    if (result) onSaved(result.data);
  }

  return (
    <Modal
      title="Traer gestante de otro EE.SS."
      description="Si ya fue registrada en otro establecimiento, su ficha y sus controles pasan al tuyo para continuar la atención."
      onClose={onClose}
    >
      <form onSubmit={onSubmit}>
        <FormGrid>
          <Field label="DNI *">
            <Input name="dni" required inputMode="numeric" pattern="[0-9]{8}" title="8 dígitos" maxLength={8} autoComplete="off" autoFocus />
          </Field>
          <Field label="Fecha de nacimiento *">
            <Input name="birth_date" type="date" required max={todayISO()} />
          </Field>
          {facilities.length > 1 && (
            <Field label="Establecimiento que la atenderá *" className={full}>
              <NativeSelect className="w-full" name="health_facility_id" required defaultValue="">
                <NativeSelectOption value="" disabled>
                  Elige el EE.SS.
                </NativeSelectOption>
                {facilities.map((f) => (
                  <NativeSelectOption key={f.id} value={f.id}>
                    {f.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          )}
        </FormGrid>
        <Hint className="mt-4">
          Hazlo solo si la gestante se atenderá aquí: el establecimiento anterior dejará de verla. El traslado queda en el historial con tu usuario.
        </Hint>
        <FormActions>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? "Trasladando..." : "Traer a mi EE.SS."}
          </Button>
        </FormActions>
      </form>
    </Modal>
  );
}
