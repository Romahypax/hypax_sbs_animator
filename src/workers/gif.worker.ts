import { GIFEncoder, applyPalette, quantize } from 'gifenc';

interface StartMessage {
  type: 'start';
  width: number;
  height: number;
  fps: number;
  total: number;
  transparent: boolean;
}

interface FrameMessage {
  type: 'frame';
  pixels: ArrayBuffer;
}

type WorkerInMessage = StartMessage | FrameMessage;

function frameDelayMs(frameIndex: number, fps: number): number {
  const start = Math.round((frameIndex * 100) / fps);
  const end = Math.round(((frameIndex + 1) * 100) / fps);
  return Math.max(1, end - start) * 10;
}

const workerSelf = self as unknown as {
  onmessage: ((ev: MessageEvent<WorkerInMessage>) => void) | null;
  postMessage: (msg: unknown, transfer?: Transferable[]) => void;
};

let encoder: ReturnType<typeof GIFEncoder> | undefined;
let config: StartMessage | undefined;
let completed = 0;

workerSelf.onmessage = (event) => {
  try {
    const msg = event.data;
    if (msg.type === 'start') {
      config = msg;
      completed = 0;
      encoder = GIFEncoder();
      workerSelf.postMessage({ type: 'ready', completed });
      return;
    }

    if (!encoder || !config) {
      throw new Error('Экспорт не инициализирован.');
    }

    const rgba = new Uint8Array(msg.pixels);
    if (rgba.length !== config.width * config.height * 4) {
      throw new Error('Неверный размер кадра.');
    }

    const delay = frameDelayMs(completed, config.fps);

    if (config.transparent) {
      let hasTransparent = false;
      for (let i = 3; i < rgba.length; i += 4) {
        if (rgba[i] === 0) {
          hasTransparent = true;
          break;
        }
      }

      const palette = quantize(rgba, 256, {
        format: 'rgba4444',
        oneBitAlpha: true,
        clearAlpha: true,
        clearAlphaThreshold: 127,
      });

      let transparentIndex = palette.findIndex((c) => (c[3] ?? 255) === 0);
      if (hasTransparent && transparentIndex === -1) {
        if (palette.length < 256) {
          palette.push([0, 0, 0, 0]);
          transparentIndex = palette.length - 1;
        } else {
          palette[palette.length - 1] = [0, 0, 0, 0];
          transparentIndex = palette.length - 1;
        }
      }

      const indexed = applyPalette(rgba, palette, 'rgba4444');
      if (hasTransparent && transparentIndex >= 0) {
        for (let p = 0; p < indexed.length; p++) {
          if (rgba[p * 4 + 3] === 0) {
            indexed[p] = transparentIndex;
          }
        }
      }

      encoder.writeFrame(indexed, config.width, config.height, {
        palette,
        repeat: 0,
        dispose: 2,
        transparent: hasTransparent,
        transparentIndex: transparentIndex >= 0 ? transparentIndex : 0,
        delay,
      });
    } else {
      const palette = quantize(rgba, 256, { format: 'rgb565' });
      const indexed = applyPalette(rgba, palette, 'rgb565');
      encoder.writeFrame(indexed, config.width, config.height, {
        palette,
        repeat: 0,
        dispose: 1,
        delay,
      });
    }

    completed++;
    if (completed === config.total) {
      encoder.finish();
      const bytes = new Uint8Array(encoder.bytes()).buffer;
      workerSelf.postMessage({ type: 'done', bytes }, [bytes]);
      encoder = undefined;
    } else {
      workerSelf.postMessage({ type: 'ready', completed });
    }
  } catch (error) {
    encoder = undefined;
    workerSelf.postMessage({
      type: 'error',
      message: error instanceof Error ? error.message : 'Не удалось создать GIF.',
    });
  }
};
