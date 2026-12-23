/**
 * Identity of a meter or voucher load (SPEC 08), shown as text and never as fields: it comes from the stay and the
 * backend ignores whatever the form would send.
 */
const ROWS = [
  ['nombre', 'Nombre'],
  ['apellido', 'Apellido'],
  ['dni', 'DNI'],
  ['email', 'Correo electrónico'],
  ['habitacion', 'Habitación'],
];

export default function CargaIdentity({ identity }) {
  return (
    <dl data-testid="carga-identity" className="mb-8 divide-y divide-border rounded-xl border border-border bg-soft px-4">
      {ROWS.map(([field, label]) => (
        <div key={field} className="flex items-baseline justify-between gap-4 py-2.5">
          <dt className="text-[0.9rem] text-muted">{label}</dt>
          <dd className="text-right font-semibold break-all text-foreground">{identity[field]}</dd>
        </div>
      ))}
    </dl>
  );
}
