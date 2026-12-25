import { useState } from 'react';
import AdminHeader from '../components/AdminHeader';
import Footer from '../components/Footer';
import {
  ReceiptAmountField,
  ReceiptEmailFields,
  ReceiptEmailStatus,
  ReceiptIdentityFields,
} from '../components/ReceiptFields';
import ReceiptTemplate from '../components/ReceiptTemplate';
import { Button, FormCard, FormRow, PageSection, SectionSubtitle } from '../components/ui';
import {
  buildPaymentReceipt,
  getDefaultReceiptDate,
  getReceiptRecipients,
  getPaymentReceiptFilename,
  validatePaymentReceipt,
} from '../lib/receipts';
import { EMAIL_SENDING_LABEL, useReceiptEmail } from '../lib/useReceiptEmail';
import { useReceiptOptions } from '../lib/useReceiptOptions';
import { useReceiptPdf } from '../lib/useReceiptPdf';

const BUTTON_LABEL = 'Enviar y Descargar PDF';
const PROCESSING_LABEL = 'Generando PDF...';

export default function ComprobantePago() {
  const [values, setValues] = useState(() => ({
    cliente: '',
    propiedad: '',
    periodo: '',
    fecha: getDefaultReceiptDate(),
    email1: '',
    email2: '',
    // Stay of the tenant picked from the search (SPEC 19); cleared when «Cliente» is edited by hand.
    inquilinoId: '',
    monto: '',
  }));
  const [errors, setErrors] = useState([]);
  const receiptOptions = useReceiptOptions();
  const { templateRef, processing, generate } = useReceiptPdf();
  const { sending, status: emailStatus, send: sendEmail, resetStatus: resetEmailStatus } = useReceiptEmail();

  const handleChange = (name, value) => setValues((current) => ({ ...current, [name]: value }));

  const handleGenerate = async () => {
    if (processing || sending) return;
    const invalidFields = validatePaymentReceipt(values);
    setErrors(invalidFields);
    if (invalidFields.length > 0) return;

    resetEmailStatus();
    const filename = getPaymentReceiptFilename(values.cliente, values.periodo);
    const blob = await generate(filename);
    const destinatarios = getReceiptRecipients(values);
    if (!blob || destinatarios.length === 0) return;

    await sendEmail({
      blob,
      filename,
      tipo: 'pago',
      destinatarios,
      cliente: values.cliente.trim(),
      periodo: values.periodo,
      inquilinoId: values.inquilinoId,
    });
  };

  const receipt = buildPaymentReceipt(values);

  return (
    <>
      <AdminHeader />

      <PageSection title="Comprobante de Pago" subtitle="Completá los datos y descargá el PDF del comprobante">
        <FormCard>
          <SectionSubtitle>Datos del comprobante</SectionSubtitle>

          <ReceiptIdentityFields values={values} errors={errors} onChange={handleChange} options={receiptOptions} />

          <ReceiptEmailFields values={values} errors={errors} onChange={handleChange} />

          <FormRow>
            <ReceiptAmountField
              name="monto"
              label="Monto ($)"
              placeholder="Ej: 200.000 o 200000,50"
              errorMessage="Ingresá un monto válido mayor a cero"
              hasError={errors.includes('monto')}
              value={values.monto}
              onChange={handleChange}
            />
            <div className="mb-8 flex items-end">
              <Button
                type="button"
                id="btnGenerar"
                className="w-full"
                processing={processing || sending}
                onClick={handleGenerate}
              >
                {sending ? EMAIL_SENDING_LABEL : processing ? PROCESSING_LABEL : BUTTON_LABEL}
              </Button>
            </div>
          </FormRow>

          <ReceiptEmailStatus status={emailStatus} />
        </FormCard>
      </PageSection>

      <ReceiptTemplate
        ref={templateRef}
        title="COMPROBANTE DE PAGO"
        content={receipt}
        rows={[
          {
            label: 'Alquiler:',
            periodo: receipt.periodo,
            periodoId: 'pdf-periodo',
            monto: receipt.monto,
            montoId: 'pdf-monto',
          },
        ]}
        total={receipt.total}
      />

      <Footer />
    </>
  );
}
