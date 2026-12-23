import { describe, expect, it } from 'vitest';
import { CALCULATOR_LINKS, HOME_LINKS, LOGIN_LINKS, VOUCHERS_LINKS, withTenantHome } from './navLinks';

describe('HOME_LINKS', () => {
  it('is «Inicio · Inquilino», and «Inquilino» opens the tenant app', () => {
    expect(HOME_LINKS).toEqual([
      { to: '/#inicio', label: 'Inicio' },
      { to: '/app', label: 'Inquilino' },
    ]);
  });
});

describe('the other public link sets', () => {
  it('keep their single «Inicio» link', () => {
    expect(LOGIN_LINKS).toEqual([{ to: '/', label: 'Inicio' }]);
    expect(VOUCHERS_LINKS).toEqual([{ to: '/#inicio', label: 'Inicio' }]);
    expect(CALCULATOR_LINKS).toEqual([{ to: '/#inicio', label: 'Inicio' }]);
  });
});

describe('withTenantHome', () => {
  it('in the browser leaves the links as they are', () => {
    expect(withTenantHome(HOME_LINKS, false)).toBe(HOME_LINKS);
  });

  it('inside the installed app points «Inicio» to /app and leaves the rest', () => {
    expect(withTenantHome(HOME_LINKS, true)).toEqual([
      { to: '/app', label: 'Inicio' },
      { to: '/app', label: 'Inquilino' },
    ]);
    expect(withTenantHome(VOUCHERS_LINKS, true)).toEqual([{ to: '/app', label: 'Inicio' }]);
  });
});
