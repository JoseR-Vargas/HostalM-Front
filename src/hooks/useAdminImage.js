import { useEffect, useState } from 'react';
import { fetchImageObjectUrl, needsAdminToken } from '../lib/adminImages';

export const PHOTO_LOAD_ERROR = 'No se pudo cargar la foto.';

/**
 * `{ src, failed }` of an image in the admin panel (SPEC 08). An image served by the API is fetched with the admin
 * token and shown through an object URL, which is freed when the component unmounts or the URL changes; `src` is
 * `null` while it loads. That includes the legacy `/uploads/...` files (see `needsAdminToken`). Any other URL is
 * returned as it is, for a plain `<img src>`.
 */
export function useAdminImage(url, token) {
  const isProtected = needsAdminToken(url);
  const [image, setImage] = useState({ url: null, src: null, failed: false });

  useEffect(() => {
    if (!isProtected) return undefined;
    const controller = new AbortController();
    let objectUrl = null;

    fetchImageObjectUrl(url, token, { signal: controller.signal })
      .then((created) => {
        if (controller.signal.aborted) {
          URL.revokeObjectURL(created);
          return;
        }
        objectUrl = created;
        setImage({ url, src: created, failed: false });
      })
      .catch(() => {
        if (!controller.signal.aborted) setImage({ url, src: null, failed: true });
      });

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url, token, isProtected]);

  if (!isProtected) return { src: url, failed: false };
  // A result of a previous URL is never shown for the current one.
  return image.url === url ? { src: image.src, failed: image.failed } : { src: null, failed: false };
}
