import { persian } from "../fixtures/persian";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadMarkdown, readMarkdown } from "./markdown";

describe("readMarkdown", () => {
  it("reads .md, .markdown, and .txt files and preserves content verbatim", async () => {
    const content = "  # Heading\r\n\r\nLine two\nNo extra headers\n";

    await expect(readMarkdown(new File([content], "note.md"))).resolves.toEqual({
      title: "note",
      content,
    });
    await expect(readMarkdown(new File([content], "notes.v2.MARKDOWN"))).resolves.toEqual({
      title: "notes.v2",
      content,
    });
    await expect(readMarkdown(new File([content], "plain.txt"))).resolves.toEqual({
      title: "plain",
      content,
    });
  });

  it("decodes UTF-8 Persian text including ZWNJ and strips leading BOM", async () => {
    const text = persian.multiline;
    const encoded = new TextEncoder().encode(text);
    const withBom = new Uint8Array([0xef, 0xbb, 0xbf, ...encoded]);
    const file = new File([withBom], `${persian.title}.md`, { type: "text/markdown;charset=utf-8" });

    await expect(readMarkdown(file)).resolves.toEqual({
      title: persian.title,
      content: text,
    });
  });

  it("handles empty files and dot-only extension filenames", async () => {
    await expect(readMarkdown(new File([""], "empty.md"))).resolves.toEqual({
      title: "empty",
      content: "",
    });
    await expect(readMarkdown(new File(["body"], ".md"))).resolves.toEqual({
      title: "",
      content: "body",
    });
  });

  it("rejects invalid UTF-8 byte sequences", async () => {
    const file = new File([new Uint8Array([0xff, 0xfe, 0x41])], "bad-utf8.txt");
    await expect(readMarkdown(file)).rejects.toThrow("File is not valid UTF-8.");
  });

  it("reports an unreadable file", async () => {
    const mockFile = {
      name: "docs/unreadable.markdown",
      arrayBuffer: vi.fn().mockRejectedValue(new DOMException("Denied", "NotReadableError")),
    } as unknown as File;

    await expect(readMarkdown(mockFile)).rejects.toThrow("Could not read file.");
  });

  it("rejects unsupported extensions and invalid inputs", async () => {
    await expect(readMarkdown(new File(["x"], "image.png"))).rejects.toThrow(/Unsupported file type/);
    await expect(readMarkdown(new File(["x"], "noext"))).rejects.toThrow(/Unsupported file type/);
    await expect(readMarkdown(new File(["x"], "note.md.exe"))).rejects.toThrow(/Unsupported file type/);
    await expect(readMarkdown(null as unknown as File)).rejects.toThrow(/Invalid file/);
    await expect(readMarkdown({} as unknown as File)).rejects.toThrow(/Invalid file/);
  });
});

describe("downloadMarkdown", () => {
  let capturedBlob: Blob | null;
  let appended: unknown[];
  let anchor: {
    href: string;
    download: string;
    hidden: boolean;
    click: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
  };
  let createObjectURL: (obj: Blob | MediaSource) => string;
  let revokeObjectURL: (url: string) => void;

  beforeEach(() => {
    vi.useFakeTimers();
    capturedBlob = null;
    appended = [];
    anchor = {
      href: "",
      download: "",
      hidden: false,
      click: vi.fn(),
      remove: vi.fn(),
    };

    vi.stubGlobal("document", {
      createElement: vi.fn(() => anchor),
      body: {
        appendChild: vi.fn((node: unknown) => {
          appended.push(node);
        }),
      },
    });

    createObjectURL = vi.fn((obj: Blob | MediaSource) => {
      capturedBlob = obj as Blob;
      return "blob:test-url";
    });
    revokeObjectURL = vi.fn();
    vi.spyOn(URL, "createObjectURL").mockImplementation(createObjectURL);
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(revokeObjectURL);
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("downloads exact UTF-8 Persian content without adding headers", async () => {
    const content = persian.exported;
    downloadMarkdown(persian.daily, content);

    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(capturedBlob).toBeInstanceOf(Blob);
    expect(capturedBlob?.type).toBe("text/markdown;charset=utf-8");
    await expect(capturedBlob?.text()).resolves.toBe(content);

    expect(anchor.href).toBe("blob:test-url");
    expect(anchor.download).toBe(`${persian.daily}.md`);
    expect(anchor.hidden).toBe(true);
    expect(appended).toEqual([anchor]);
    expect(anchor.click).toHaveBeenCalledOnce();
    expect(anchor.remove).toHaveBeenCalledOnce();

    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:test-url");
  });

  it("sanitizes unsafe, empty, reserved, and duplicate-extension filenames", () => {
    const cases: Array<[string, string]> = [
      ["", "note.md"],
      ["   ", "note.md"],
      ["..", "note.md"],
      ["../..", "note.md"],
      [".md", "note.md"],
      ["report.md", "report.md"],
      ["report.MD/", "report.md"],
      ['a<b>c:d"e/f\\g|h?i*j', "a-b-c-d-e-f-g-h-i-j.md"],
      ["a\u0000b\tc\nd", "a b c d.md"],
      ["CON", "_CON.md"],
      ["con.draft", "_con.draft.md"],
      ["a".repeat(200), `${"a".repeat(120)}.md`],
    ];

    for (const [input, expected] of cases) {
      downloadMarkdown(input, "body");
      expect(anchor.download).toBe(expected);
    }
  });

  it("cleans up anchor and revokes object URL even if click throws", () => {
    anchor.click.mockImplementation(() => {
      throw new Error("click failed");
    });

    expect(() => downloadMarkdown("safe", "body")).toThrow("click failed");
    expect(anchor.remove).toHaveBeenCalledOnce();
    vi.runAllTimers();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:test-url");
  });
});
