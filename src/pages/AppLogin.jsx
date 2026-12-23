import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { PATHS } from '../app/paths';
import { getInquilinoToken, setInquilinoToken } from '../auth/inquilinoSession';
import GoogleSignInButton from '../components/GoogleSignInButton';
import { AccountPage, FormError, fieldSetter } from '../components/TenantAccount';
import { Button, Field } from '../components/ui';
import { loginInquilino, validateLoginInquilino } from '../lib/inquilinoAuth';

/** `/app/login` (SPEC 05): tenant sign-in with email and password, or with Google. */
export default function AppLogin() {
  const navigate = useNavigate();
  const [values, setValues] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [saving, setSaving] = useState(false);

  if (getInquilinoToken()) return <Navigate to={PATHS.appPerfil} replace />;

  const handleChange = fieldSetter(setValues);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const credentials = { email: values.email.trim(), password: values.password };
    const fieldErrors = validateLoginInquilino(credentials);
    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length) return;

    setSaving(true);
    setServerError('');
    try {
      const { access_token: token } = await loginInquilino(credentials);
      setInquilinoToken(token);
      navigate(PATHS.appPerfil, { replace: true });
    } catch (error) {
      setServerError(error.message);
      setSaving(false);
    }
  };

  return (
    <AccountPage title="Iniciar sesión" subtitle="Entrá con el correo y la contraseña de tu registro.">
      <form id="appLoginForm" noValidate onSubmit={handleSubmit}>
        <Field
          variant="compact"
          id="appLoginEmail"
          label="Correo electrónico"
          type="email"
          autoComplete="email"
          value={values.email}
          onChange={handleChange('email')}
          error={Boolean(errors.email)}
          errorMessage={errors.email}
        />
        <Field
          variant="compact"
          id="appLoginPassword"
          label="Contraseña"
          type="password"
          autoComplete="current-password"
          value={values.password}
          onChange={handleChange('password')}
          error={Boolean(errors.password)}
          errorMessage={errors.password}
        />
        <FormError message={serverError} />
        <Button type="submit" variant="primary" processing={saving} className="w-full">
          Iniciar sesión
        </Button>
      </form>

      <div className="mt-6 flex flex-col items-center gap-4">
        <GoogleSignInButton />
        <p className="text-[0.9rem] text-muted">
          ¿Primera vez?{' '}
          <Link to={PATHS.appRegistro} className="font-semibold text-primary">
            Registrarme como inquilino
          </Link>
        </p>
      </div>
    </AccountPage>
  );
}
