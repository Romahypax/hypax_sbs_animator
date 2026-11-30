import type { ProjectState } from './projectState';

function frameStep(elapsedMs: number, fps: number, totalFrames: number): number {
  if (totalFrames <= 1) return 0;
  return Math.floor((Math.max(0, elapsedMs) * fps) / 1000 + 1e-9) % totalFrames;
}

function nextPlaybackIndex(
  startIndex: number,
  elapsedMs: number,
  fps: number,
  totalFrames: number
): number {
  if (totalFrames <= 1) return 0;
  return (startIndex + frameStep(elapsedMs, fps, totalFrames)) % totalFrames;
}

export class PlaybackController {
  private animationId = 0;
  private startTime = 0;
  private startIndex = 0;

  constructor(
    private readonly state: ProjectState,
    private readonly onFrame: () => void,
    private readonly onStop: () => void
  ) {}

  start(): void {
    if (this.state.isPlaying || this.state.isExporting) return;
    this.state.isPlaying = true;
    this.startIndex = this.state.project.activeFrameIndex;
    this.startTime = performance.now();
    this.onFrame();
    this.animationId = requestAnimationFrame(this.tick);
  }

  stop(): void {
    if (!this.state.isPlaying) return;
    this.state.isPlaying = false;
    cancelAnimationFrame(this.animationId);
    const maxIndex = Math.max(0, this.state.activeLayer.frames.length - 1);
    if (this.state.project.activeFrameIndex > maxIndex) {
      this.state.project.activeFrameIndex = maxIndex;
    }
    this.onStop();
  }

  retime(): void {
    if (!this.state.isPlaying) return;
    this.startIndex = this.state.project.activeFrameIndex;
    this.startTime = performance.now();
  }

  private tick = (now: number) => {
    if (!this.state.isPlaying) return;
    const { project } = this.state;
    const total = this.state.playbackFrameCount;
    const nextIndex = nextPlaybackIndex(
      this.startIndex,
      now - this.startTime,
      project.fps,
      total
    );
    if (nextIndex !== project.activeFrameIndex) {
      project.activeFrameIndex = nextIndex;
      this.onFrame();
    }
    this.animationId = requestAnimationFrame(this.tick);
  };
}
