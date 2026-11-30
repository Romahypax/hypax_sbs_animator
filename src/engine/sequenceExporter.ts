import JSZip from 'jszip';
import type { CanvasRenderer } from './renderer';

export class SequenceExporter {
  constructor(private readonly renderer: CanvasRenderer) {}

  async exportZip(
    totalFrames: number,
    backgroundColor: string | null,
    onProgress: (completed: number, total: number) => void
  ): Promise<Blob> {
    if (totalFrames <= 0) {
      throw new Error('В анимации нет кадров.');
    }

    const zip = new JSZip();
    const digits = Math.max(3, String(totalFrames).length);

    for (let i = 0; i < totalFrames; i++) {
      onProgress(i, totalFrames);
      const blob = await this.renderer.renderPngBlobAt(i, backgroundColor);
      const fileName = `frame_${String(i + 1).padStart(digits, '0')}.png`;
      zip.file(fileName, blob);
    }

    onProgress(totalFrames, totalFrames);
    return zip.generateAsync({ type: 'blob' });
  }
}
