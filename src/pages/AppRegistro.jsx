import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { PATHS } from '../app/paths';
import { getInquilinoToken, setInquilinoToken } from '../auth/inquilinoSession';
import GoogleSignInButton from '../components/GoogleSignInButton';
import { AccountPage, FormError, SedeField, fieldSetter, useSedesOpciones } from '../components/TenantAccount';
import { Button, Field } from '../components/ui';
import { useVolver } from '../hooks/useVolver';
import { registrarInquilino, registroPayload, validateRegistro } from '../lib/inquilinoAuth';
import { withVolver } from '../lib/returnPath';

const EMPTY = { nombre: '', apellido: '', dni: '', email: '', password: '', sedeId: '' };

// [field, id, label, input props]
const FIELDS = [
  ['nombre', 'registroNombre', 'Nombre', { autoComplete: 'given-name' }],
  ['apellido', 'registroApellido', 'Apellido', { autoComplete: 'family-name' }],
  ['dni', 'registroDni', 'DNI', { inputMode: 'numeric' }],
  ['email', 'registroEmail', 'Correo electrónico', { type: 'email', autoComplete: 'email' }],
  ['password', 'registroPassword', 'Contraseña', { type: 'password', autoComplete: 'new-password', help: 'Entre 8 y 72 caracteres.' }],
];

function RegistroForm({ volver }) {
  const navigate = useNavigate();
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [saving, setSaving] = useState(false);
  const sedes = useSedesOpciones((list) => {
    if (list.length === 1) setValues((previous) => ({ ...previous, sedeId: previous.sedeId || list[0]._id }));
  });

  const handleChange = fieldSetter(setValues);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const fieldErrors = validateRegistro(values);
    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length) return;

    setSaving(true);
    setServerError('');
    try {
      const { access_token: token } = await registrarInquilino(registroPayload(values));
      setInquilinoToken(token);
      navigate(volver, { replace: true });
    } catch (error) {
      setServerError(error.message);
      setSaving(false);
    }
  };

  return (
    <AccountPage title="Registrarme como inquilino" subtitle="Cargá tus datos. El hostal confirma tu registro y te asigna la unidad.">
      <form id="registroForm" noValidate onSubmit={handleSubmit}>
        {FIELDS.map(([name, id, label, props]) => (
          <Field
            key={id}
            variant="compact"
            id={id}
            label={label}
            value={values[name]}
            onChange={handleChange(name)}
            error={Boolean(errors[name])}
            errorMessage={errors[name]}
            {...props}
          />
        ))}
        <SedeField
          id="registroSede"
          value={values.sedeId}
          onChange={handleChange('sedeId')}
          error={errors.sedeId}
          sedes={sedes.sedes}
          status={sedes.status}
          onRetry={sedes.retry}
        />
        <FormError message={serverError} />
        <Button type="submit" variant="primary" processing={saving} className="w-full">
          Crear cuenta
        </Button>
      </form>

      <div className="mt-6 flex flex-col items-center gap-4">
        <GoogleSignInButton volver={volver} />
        <p className="text-[0.9rem] text-muted">
          ¿Ya tenés cuenta?{' '}
          <Link to={withVolver(PATHS.appLogin, volver)} className="font-semibold text-primary">
            Iniciar sesión
          </Link>
        </p>
      </div>
    </AccountPage>
  );
}

/**
 * `/app/registro` (SPEC 05): the tenant creates an account with a password, or continues with Google.
 * Then it opens `?volver=` like the login (SPEC 08).
 */
export default function AppRegistro() {
  const volver = useVolver();
  if (getInquilinoToken()) return <Navigate to={volver} replace />;
  return <RegistroForm volver={volver} />;
}
