export interface HistoryCommand {
  undo(): void;
  redo(): void;
}

const MAX_HISTORY_STEPS = 10;

export class HistoryStack {
  private undoStack: HistoryCommand[] = [];
  private redoStack: HistoryCommand[] = [];

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  execute(command: HistoryCommand): void {
    command.redo();
    this.undoStack.push(command);
    if (this.undoStack.length > MAX_HISTORY_STEPS) {
      this.undoStack.shift();
    }
    this.redoStack.length = 0;
  }

  undo(): boolean {
    const command = this.undoStack.pop();
    if (!command) return false;
    command.undo();
    this.redoStack.push(command);
    if (this.redoStack.length > MAX_HISTORY_STEPS) {
      this.redoStack.shift();
    }
    return true;
  }

  redo(): boolean {
    const command = this.redoStack.pop();
    if (!command) return false;
    command.redo();
    this.undoStack.push(command);
    if (this.undoStack.length > MAX_HISTORY_STEPS) {
      this.undoStack.shift();
    }
    return true;
  }
}
