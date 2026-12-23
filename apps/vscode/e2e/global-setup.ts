import { downloadAndUnzipVSCode } from "@vscode/test-electron";

/** Set RAASTA_VSCODE to an installed VS Code to skip the download. */
export default async function setup(): Promise<void> {
  process.env.RAASTA_VSCODE ??= await downloadAndUnzipVSCode(process.env.RAASTA_VSCODE_VERSION ?? "stable");
}
