import { RECEIPT_MONTHS } from '../lib/receipts';
import { formatMontoInputWithCaret } from '../lib/money';
import { useCaretRestore } from '../lib/useCaretRestore';
import DatePickerField from './DatePickerField';
import SelectField from './SelectField';
import { Banner, Field, FormRow } from './ui';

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
 * The period is a Preline Advanced Select (month name) and the date a Preline Advanced Datepicker (`YYYY-MM-DD`);
 * both fall back to the native controls if their plugin cannot be loaded.
 */
export function ReceiptIdentityFields({ values, errors, onChange }) {
  const handleChange = (event) => onChange(event.target.name, event.target.value);

  const field = (name, label, errorMessage, props) => (
    <Field
      groupId={`group-${name}`}
      id={name}
      label={label}
      value={values[name]}
      onChange={handleChange}
      error={errors.includes(name)}
      errorMessage={errorMessage}
      {...props}
    />
  );

  return (
    <>
      <FormRow>
        {field('cliente', 'Cliente', 'Ingresá el nombre del cliente', {
          type: 'text',
          placeholder: 'Ej: Jennifer Martínez',
          autoComplete: 'off',
        })}
        {field('propiedad', 'Propiedad', 'Ingresá la dirección o propiedad', {
          type: 'text',
          placeholder: 'Ej: Humberto Primo 3070 Habitación 4',
          autoComplete: 'off',
        })}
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
 * filled, the generated PDF is also emailed to them.
 */
export function ReceiptEmailFields({ values, errors, onChange }) {
  const handleChange = (event) => onChange(event.target.name, event.target.value);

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

