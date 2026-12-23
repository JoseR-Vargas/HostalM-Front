import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchImageObjectUrl, needsAdminToken } from './adminImages';

const { createObjectURL } = URL;
afterEach(() => {
  URL.createObjectURL = createObjectURL;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('needsAdminToken (SPEC 08)', () => {
  it('is true for the images served by the API', () => {
    expect(needsAdminToken('http://localhost:3000/api/vouchers/v1/image/a.png')).toBe(true);
    expect(needsAdminToken('http://localhost:3000/api/calculos-medidor/c1/foto-actual')).toBe(true);
    expect(needsAdminToken('/api/vouchers/v1/image/a.png')).toBe(true);
  });

  it('is true for the legacy upload files, which are admin only too (backlog S2)', () => {
    expect(needsAdminToken('http://localhost:3000/uploads/vouchers/old.jpeg')).toBe(true);
    expect(needsAdminToken('http://localhost:3000/uploads/contadores/foto.png')).toBe(true);
    expect(needsAdminToken('/uploads/vouchers/recibo.pdf')).toBe(true);
  });

  it('is false for other urls and empty values', () => {
    expect(needsAdminToken('https://cdn.example.com/doc.pdf')).toBe(false);
    expect(needsAdminToken('http://localhost:3000/u/a.png')).toBe(false);
    expect(needsAdminToken('http://localhost:3000/apis/x.png')).toBe(false);
    expect(needsAdminToken('http://localhost:3000/uploadsx/a.png')).toBe(false);
    expect(needsAdminToken('')).toBe(false);
    expect(needsAdminToken(undefined)).toBe(false);
  });
});

describe('fetchImageObjectUrl', () => {
  it('GETs the image with the admin token and returns an object url', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(new Blob(['png'], { type: 'image/png' })));
    vi.stubGlobal('fetch', fetchMock);
    URL.createObjectURL = vi.fn().mockReturnValue('blob:foto');

    await expect(fetchImageObjectUrl('http://localhost:3000/api/vouchers/v1/image/a.png', 'admin-tok')).resolves.toBe('blob:foto');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/api/vouchers/v1/image/a.png');
    expect(init.headers.Authorization).toBe('Bearer admin-tok');
    expect(URL.createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
  });

  it('rejects on a non-2xx status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 401 })));
    await expect(fetchImageObjectUrl('http://localhost:3000/api/x', 't')).rejects.toThrow('HTTP 401');
  });
});
