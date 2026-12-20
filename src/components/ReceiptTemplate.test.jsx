import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import ReceiptTemplate from './ReceiptTemplate';

const BLACK = 'rgb(0, 0, 0)';

function renderReceipt() {
  return render(
    <ReceiptTemplate
      title="COMPROBANTE DE PAGO"
      content={{ fecha: '19/12/2026', cliente: 'GENESIS HEREDIA', propiedad: 'HUMBERTO PRIMO' }}
      rows={[
        {
          label: 'Alquiler:',
          periodo: 'DICIEMBRE',
          periodoId: 'pdf-periodo',
          monto: '$100.000,00',
          montoId: 'pdf-monto',
        },
      ]}
      total="$100.000,00"
    />,
  );
}

describe('ReceiptTemplate', () => {
  afterEach(cleanup);

  it('renders every receipt text in black', () => {
    const { container, getByText, getAllByText } = renderReceipt();

    expect(getComputedStyle(container.querySelector('#pdfTemplate > div')).color).toBe(BLACK);
    const texts = [
      getByText('COMPROBANTE DE PAGO'),
      getByText('CLIENTE:'),
      getByText('Concepto'),
      getByText('Alquiler:'),
      getByText('DICIEMBRE'),
      ...getAllByText('$100.000,00'),
      container.querySelector('#pdf-fecha'),
      container.querySelector('#pdf-cliente'),
      container.querySelector('#pdf-propiedad'),
    ];
    for (const element of texts) {
      expect(getComputedStyle(element).color).toBe(BLACK);
    }
  });

  it('draws the divider line in black', () => {
    const { container } = renderReceipt();

    expect(container.querySelector('hr').style.borderTop).toBe('1.5px solid rgb(0, 0, 0)');
  });

  it('keeps the green "PAGADO" stamp', () => {
    const { getByText } = renderReceipt();

    expect(getComputedStyle(getByText('PAGADO')).color).toBe('rgba(0, 130, 0, 0.52)');
  });
});
