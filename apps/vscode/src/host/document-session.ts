import { ChangeSet, type Text } from "@codemirror/state";
import * as vscode from "vscode";
import { SyncServer, type SyncClientHandle } from "../shared/sync-server.js";
import { textOf } from "../shared/text.js";

/** Connects the editors open on one file to its TextDocument, which owns the text, saving and undo. */
export class DocumentSession {
  readonly server: SyncServer;

  constructor(
    readonly document: vscode.TextDocument,
    /** The editor VS Code sends undo and redo to. */
    private readonly activeClient: () => SyncClientHandle | null,
    onRefused: () => void,
  ) {
    this.server = new SyncServer(textOf(document.getText()), {
      apply: async (changes, base) => vscode.workspace.applyEdit(this.toEdit(changes, base)),
      onRefused,
    });
  }

  documentChanged(event: vscode.TextDocumentChangeEvent): void {
    if (!event.contentChanges.length) return;
    const { text } = this.server;
    const at = (p: vscode.Position) => text.line(p.line + 1).from + p.character;
    try {
      const changes = ChangeSet.of(
        event.contentChanges.map((c) => ({ from: at(c.range.start), to: at(c.range.end), insert: textOf(c.text) })),
        text.length,
      );
      this.server.documentChanged(changes, event.reason === undefined ? null : this.activeClient());
    } catch (error) {
      console.error("[raasta] Unexpected document change", error);
    }
    if (this.server.text.length !== this.length()) this.server.reset(textOf(this.document.getText()));
  }

  undoOrRedo(client: SyncClientHandle, command: "undo" | "redo"): Promise<void> {
    return this.server.enqueue(async () => {
      if (this.activeClient() === client) await vscode.commands.executeCommand(command);
    });
  }

  /** Length of the document with LF line endings. */
  private length(): number {
    const { document } = this;
    const last = document.lineAt(document.lineCount - 1);
    const breaks = document.lineCount - 1;
    return document.offsetAt(last.range.end) - (document.eol === vscode.EndOfLine.CRLF ? breaks : 0);
  }

  private toEdit(changes: ChangeSet, base: Text): vscode.WorkspaceEdit {
    const edit = new vscode.WorkspaceEdit();
    const position = (offset: number) => {
      const line = base.lineAt(offset);
      return new vscode.Position(line.number - 1, offset - line.from);
    };
    changes.iterChanges((from, to, _fromB, _toB, inserted) => {
      edit.replace(this.document.uri, new vscode.Range(position(from), position(to)), inserted.toString());
    });
    return edit;
  }
}
