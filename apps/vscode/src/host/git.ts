import * as vscode from "vscode";
import { refOf, type Pair } from "./diff-sides.js";

/** The parts of the built-in Git extension's API that Raasta uses. */
interface Repository {
  readonly state: { readonly onDidChange: vscode.Event<void> };
  show(ref: string, path: string): Promise<string>;
  getCommit(ref: string): Promise<{ readonly hash: string }>;
  getMergeBase(ref1: string, ref2: string): Promise<string | undefined>;
}
interface GitApi {
  toGitUri(uri: vscode.Uri, ref: string): vscode.Uri;
  getRepository(uri: vscode.Uri): Repository | null;
}
interface GitExtension {
  readonly enabled: boolean;
  getAPI(version: 1): GitApi;
}

async function gitApi(): Promise<GitApi | null> {
  const extension = vscode.extensions.getExtension<GitExtension>("vscode.git");
  if (!extension) return null;
  try {
    const git = await extension.activate();
    return git.enabled ? git.getAPI(1) : null;
  } catch {
    return null;
  }
}

/** The last committed version of a file and the file itself, or why there is none. */
export async function headOf(
  uri: vscode.Uri,
): Promise<{ original: vscode.Uri; modified: vscode.Uri } | "changesNoGit" | "changesNew"> {
  const git = await gitApi();
  const file = workingFile(uri);
  const repository = git?.getRepository(file);
  if (!git || !repository) return "changesNoGit";
  try {
    await repository.show("HEAD", file.fsPath);
  } catch {
    return "changesNew";
  }
  return { original: git.toGitUri(file, "HEAD"), modified: file };
}

/** Two committed versions with the older one first, or null when neither commit is based on the other. */
export async function commitOrder(a: vscode.Uri, b: vscode.Uri): Promise<Pair<vscode.Uri> | null> {
  const refs = [refOf(a), refOf(b)] as const;
  if (!refs[0] || !refs[1]) return null;
  const repository = (await gitApi())?.getRepository(workingFile(b));
  if (!repository) return null;
  try {
    const [x, y] = await Promise.all([repository.getCommit(refs[0]), repository.getCommit(refs[1])]);
    if (x.hash === y.hash) return null;
    const base = await repository.getMergeBase(x.hash, y.hash);
    if (base === x.hash) return { original: a, modified: b };
    return base === y.hash ? { original: b, modified: a } : null;
  } catch {
    return null;
  }
}

/** The file on disk behind a version that Git holds. */
export function workingFile(uri: vscode.Uri): vscode.Uri {
  return uri.scheme === "git" ? uri.with({ scheme: "file", query: "", fragment: "" }) : uri;
}

/** Commits, checkouts and staging can change the version that a file is compared with. */
export function onRepositoryChange(uri: vscode.Uri, listener: () => void): vscode.Disposable {
  let subscription: vscode.Disposable | undefined;
  let disposed = false;
  void gitApi().then((git) => {
    if (!disposed) subscription = git?.getRepository(uri)?.state.onDidChange(listener);
  });
  return new vscode.Disposable(() => {
    disposed = true;
    subscription?.dispose();
  });
}
