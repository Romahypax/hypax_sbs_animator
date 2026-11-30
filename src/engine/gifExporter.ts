import GifWorker from '../workers/gif.worker?worker&inline';
import { CANVAS_HEIGHT, CANVAS_WIDTH } from './projectState';
import type { CanvasRenderer } from './renderer';

export class GifExporter {
  constructor(private readonly renderer: CanvasRenderer) {}

  export(
    totalFrames: number,
    backgroundColor: string | null,
    fps: number,
    onProgress: (completed: number, total: number) => void
  ): Promise<ArrayBuffer> {
    return new Promise((resolve, reject) => {
      if (totalFrames <= 0) {
        reject(new Error('В анимации нет кадров.'));
        return;
      }

      const worker = new GifWorker();

      const fail = (err: Error) => {
        worker.terminate();
        reject(err);
      };

      worker.onerror = () =>
        fail(new Error('Не удалось запустить обработку GIF. Попробуйте ещё раз.'));
      worker.onmessageerror = () =>
        fail(new Error('Не удалось получить GIF. Попробуйте ещё раз.'));

      worker.onmessage = (event) => {
        const msg = event.data as
          | { type: 'error'; message: string }
          | { type: 'done'; bytes: ArrayBuffer }
          | { type: 'ready'; completed: number };

        if (msg.type === 'error') {
          fail(new Error(msg.message));
          return;
        }

        if (msg.type === 'done') {
          onProgress(totalFrames, totalFrames);
          worker.terminate();
          resolve(msg.bytes);
          return;
        }

        onProgress(msg.completed, totalFrames);
        try {
          if (msg.completed < 0 || msg.completed >= totalFrames) {
            throw new Error('Не удалось прочитать кадр.');
          }
          const pixels = this.renderer.renderExportFrameAt(
            msg.completed,
            backgroundColor
          ).data.buffer;
          worker.postMessage({ type: 'frame', pixels }, [pixels]);
        } catch (err) {
          fail(err instanceof Error ? err : new Error('Не удалось обработать кадр.'));
        }
      };

      worker.postMessage({
        type: 'start',
        width: CANVAS_WIDTH,
        height: CANVAS_HEIGHT,
        fps,
        total: totalFrames,
        transparent: backgroundColor === null,
      });
    });
  }
}
