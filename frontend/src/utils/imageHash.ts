/**
 * Compute a 64-bit perceptual difference hash (dHash) as a 16-hex-char string.
 * Runs fully client-side on an offscreen 9x8 canvas (no face biometrics stored).
 */
export async function computeImageDHash(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 9;
          canvas.height = 8;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            URL.revokeObjectURL(url);
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0, 9, 8);
          const { data } = ctx.getImageData(0, 0, 9, 8);
          let bits = '';
          for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
              const i1 = (y * 9 + x) * 4;
              const i2 = (y * 9 + x + 1) * 4;
              const g1 = 0.299 * data[i1] + 0.587 * data[i1 + 1] + 0.114 * data[i1 + 2];
              const g2 = 0.299 * data[i2] + 0.587 * data[i2 + 1] + 0.114 * data[i2 + 2];
              bits += g1 > g2 ? '1' : '0';
            }
          }
          let hex = '';
          for (let i = 0; i < 64; i += 4) {
            hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
          }
          URL.revokeObjectURL(url);
          resolve(hex);
        } catch {
          URL.revokeObjectURL(url);
          resolve(null);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    } catch {
      resolve(null);
    }
  });
}
