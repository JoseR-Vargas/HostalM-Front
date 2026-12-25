import { RECEIPT_MONTHS } from '../lib/receipts';
import { formatMontoInputWithCaret } from '../lib/money';
import { useCaretRestore } from '../lib/useCaretRestore';
import ComboboxField from './ComboboxField';
import DatePickerField from './DatePickerField';
import SelectField from './SelectField';
import { Banner, Field, FormRow } from './ui';

const NO_OPTIONS = { clientes: [], propiedades: [], error: '' };

/**
 * Money input that adds thousands dots while typing and keeps the caret in place.
 * `name` is the form field; it is also the input id and the wrapper id suffix (`group-<name>`).
 */
export function ReceiptAmountField({ name, label, placeholder, errorMessage, hasError, value, onChange }) {
  const { inputRef, setCaret } = useCaretRestore();

  const handleChange = (event) => {
    const { value: masked, caret } = formatMontoInputWithCaret(event.target.value, event.target.selectionStart);
    onChange(name, masked);
    setCaret(caret);
  };

  return (
    <Field
      groupId={`group-${name}`}
      id={name}
      label={label}
      type="text"
      inputMode="numeric"
      placeholder={placeholder}
      autoComplete="off"
      ref={inputRef}
      value={value}
      onChange={handleChange}
      error={hasError}
      errorMessage={errorMessage}
    />
  );
}

/**
 * Client, property, period and receipt date, shared by both receipt forms.
 * `errors` is the list of invalid field names; `onChange(name, value)` receives the edits.
 * «Cliente» and «Propiedad» are comboboxes over `options` (see `useReceiptOptions`): typing stays free text, and
 * choosing a suggestion applies its `fill` (client, property and both emails, or only the property of a free unit)
 * through `onChange`. A tenant suggestion also fills `inquilinoId` (its stay, SPEC 19). Typing in «Cliente» or
 * «Propiedad», or picking a free unit, clears it: a receipt edited by hand is not tied to a stay. `options.error` is shown as a notice; the form keeps
 * working by hand.
 * The period is a Preline Advanced Select (month name) and the date a Preline Advanced Datepicker (`YYYY-MM-DD`);
 * both fall back to the native controls if their plugin cannot be loaded.
 */
export function ReceiptIdentityFields({ values, errors, onChange, options = NO_OPTIONS }) {
  const handleChange = (event) => onChange(event.target.name, event.target.value);
  // Typing a client or a property by hand unties the receipt from the picked stay.
  const handleManualChange = (event) => {
    handleChange(event);
    onChange('inquilinoId', '');
  };
  const applyFill = ({ fill }) => {
    for (const [name, value] of Object.entries(fill)) onChange(name, value);
    // A free unit fills only the property: it is not a tenant's receipt.
    if (!('inquilinoId' in fill)) onChange('inquilinoId', '');
  };

  const combobox = (name, label, errorMessage, placeholder, comboboxOptions) => (
    <ComboboxField
      groupId={`group-${name}`}
      id={name}
      label={label}
      placeholder={placeholder}
      value={values[name]}
      onChange={handleManualChange}
      options={comboboxOptions}
      onSelect={applyFill}
      error={errors.includes(name)}
      errorMessage={errorMessage}
    />
  );

  return (
    <>
      {options.error && (
        <Banner id="receiptOptionsError" tone="error" role="status" className="mb-8 p-4">
          {options.error}
        </Banner>
      )}
      <FormRow>
        {combobox('cliente', 'Cliente', 'Ingresá el nombre del cliente', 'Ej: Jennifer Martínez', options.clientes)}
        {combobox(
          'propiedad',
          'Propiedad',
          'Ingresá la dirección o propiedad',
          'Ej: Humberto Primo 3070 Habitación 4',
          options.propiedades,
        )}
      </FormRow>

      <FormRow>
        <SelectField
          id="periodo"
          groupId="group-periodo"
          label="Período"
          placeholder="— Seleccioná el mes —"
          options={RECEIPT_MONTHS}
          value={values.periodo}
          onChange={handleChange}
          error={errors.includes('periodo')}
          errorMessage="Seleccioná el período"
        />
        {/* The input is `fechaRecibo` (hook id), the form value `fecha`. */}
        <DatePickerField
          id="fechaRecibo"
          name="fecha"
          groupId="group-fecha"
          label="Fecha del recibo"
          value={values.fecha}
          onChange={handleChange}
          error={errors.includes('fecha')}
          errorMessage="Seleccioná la fecha del recibo"
        />
      </FormRow>
    </>
  );
}

/**
 * Optional recipient emails (at most two) shared by both receipt forms. When at least one is
 * filled, the generated PDF is also emailed to them. Editing one clears `inquilinoId`.
 */
export function ReceiptEmailFields({ values, errors, onChange }) {
  // An address typed by hand unties the receipt from the picked stay (SPEC 19): it may go to someone else.
  const handleChange = (event) => {
    onChange(event.target.name, event.target.value);
    onChange('inquilinoId', '');
  };

  const field = (name, label) => (
    <Field
      groupId={`group-${name}`}
      id={name}
      label={label}
      type="email"
      placeholder="Ej: cliente@correo.com"
      autoComplete="off"
      value={values[name]}
      onChange={handleChange}
      error={errors.includes(name)}
      errorMessage="Ingresá un correo válido"
    />
  );

  return (
    <FormRow>
      {field('email1', 'Correo destinatario')}
      {field('email2', 'Correo destinatario 2 (opcional)')}
    </FormRow>
  );
}

/** Result of emailing the receipt (`status` is `{ tone, message }` or `null`). */
export function ReceiptEmailStatus({ status }) {
  if (!status) return null;
  return (
    <Banner
      id="receiptEmailStatus"
      tone={status.tone}
      role={status.tone === 'error' ? 'alert' : 'status'}
      className="mt-6 px-6 py-4 text-center font-semibold"
    >
      {status.message}
    </Banner>
  );
}

