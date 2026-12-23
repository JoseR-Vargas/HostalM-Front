import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { PATHS } from '../app/paths';
import { setInquilinoToken } from '../auth/inquilinoSession';
import { AccountPage, FormError, SedeField, fieldSetter, useSedesOpciones } from '../components/TenantAccount';
import { Button, Field } from '../components/ui';
import { useVolver } from '../hooks/useVolver';
import { clearRegistroGoogle, readRegistroGoogle, registrarConGoogle, validateRegistroGoogle } from '../lib/inquilinoAuth';
import { withVolver } from '../lib/returnPath';

/** The Google data of this visit: router state first, then the copy kept for a reload. */
function useRegistroGoogle() {
  const { state } = useLocation();
  return state?.registroToken ? state : readRegistroGoogle();
}

function RegistroGoogleForm({ registro, volver }) {
  const navigate = useNavigate();
  const [values, setValues] = useState({ nombre: registro.nombre ?? '', apellido: registro.apellido ?? '', dni: '', sedeId: '' });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [saving, setSaving] = useState(false);
  const sedes = useSedesOpciones((list) => {
    if (list.length === 1) setValues((previous) => ({ ...previous, sedeId: previous.sedeId || list[0]._id }));
  });

  const handleChange = fieldSetter(setValues);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const fieldErrors = validateRegistroGoogle(values);
    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length) return;

    setSaving(true);
    setServerError('');
    try {
      const { access_token: token } = await registrarConGoogle({
        registroToken: registro.registroToken,
        nombre: values.nombre.trim(),
        apellido: values.apellido.trim(),
        dni: values.dni.trim(),
        sedeId: values.sedeId,
      });
      setInquilinoToken(token);
      clearRegistroGoogle();
      navigate(volver, { replace: true });
    } catch (error) {
      setServerError(error.message);
      setSaving(false);
    }
  };

  return (
    <AccountPage title="Completá tu perfil" subtitle="Google no nos da tu DNI ni tu sede. Completalos para terminar.">
      {registro.email && (
        <p className="mb-6 rounded-lg bg-band px-4 py-3 text-center text-[0.9rem] text-muted">
          Cuenta de Google: <span className="font-semibold text-foreground">{registro.email}</span>
        </p>
      )}
      <form id="registroGoogleForm" noValidate onSubmit={handleSubmit}>
        {[
          ['nombre', 'googleNombre', 'Nombre', {}],
          ['apellido', 'googleApellido', 'Apellido', {}],
          ['dni', 'googleDni', 'DNI', { inputMode: 'numeric' }],
        ].map(([name, id, label, props]) => (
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
          id="googleSede"
          value={values.sedeId}
          onChange={handleChange('sedeId')}
          error={errors.sedeId}
          sedes={sedes.sedes}
          status={sedes.status}
          onRetry={sedes.retry}
        />
        <FormError message={serverError} />
        <Button type="submit" variant="primary" processing={saving} className="w-full">
          Terminar registro
        </Button>
      </form>
    </AccountPage>
  );
}

/**
 * `/app/registro/google` (SPEC 05): after a first Google login, asks for the DNI and the sede. The `?volver=`
 * of the login is kept until the registration ends (SPEC 08).
 */
export default function AppRegistroGoogle() {
  const registro = useRegistroGoogle();
  const volver = useVolver();
  if (!registro) return <Navigate to={withVolver(PATHS.appRegistro, volver)} replace />;
  return <RegistroGoogleForm registro={registro} volver={volver} />;
}
