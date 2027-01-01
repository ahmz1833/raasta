import { linkedNote } from "./note-links";
import { matchesShortcut, shortcutLabel } from "./shortcuts";
import { useCallback, useContext, useEffect, useRef, useState, type DragEvent, type RefObject } from "react";
import { hasInternalDragType } from "./explorer-dnd";
import { useLiveQuery } from "dexie-react-hooks";
import { useConfirmDialog } from "./Dialogs";
import { WorkspaceMenu, type WorkspaceActionOptions } from "./WorkspaceMenu";
import {
  bookmarks,
  connect,
  fallbackWorkspaceAfterRemoval,
  home,
  isRemovableBrowserWorkspace,
  releaseBrowserWorkspace,
  removeBrowserWorkspace,
  type Bookmark,
} from "./storage/registry";
import { remapPinnedNoteId } from "./pinned-notes";
import type { Store, Snapshot } from "./storage/store";
import {
  assertHandlePermission,
  isSecureContext,
  openExternalLink,
  registerServiceWorker,
  requestPersistentStorage,
} from "./platform/browser";
import { RaastaEditor } from "@raasta/react";
import { AlertDialog as AlertDialogPrimitive } from "radix-ui";
import { toast } from "sonner";
import {
  BookOpen,
  Check,
  Command as CommandIcon,
  Download,
  FileText,
  FileUp,
  Focus,
  PanelLeft,
  Pencil,
  Plus,
  Search,
  Settings as SettingsIcon,
  Trash2,
} from "lucide-react";
import { LanguageContext, useT } from "./i18n";
import { Preferences } from "./Settings";
import { Explorer } from "./Explorer";
import { Metadata } from "./Organize";
import { emptyScope, folderPath, type Folder, type Scope } from "./organization";
import { Reading } from "./Reading";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { Toaster } from "@/components/ui/sonner";
import type { Note } from "./db";
import { useDraft, type DraftStatus, type UseDraftResult } from "./useDraft";
import { useTitleRename, type TitleRenameFn } from "./useTitleRename";
import { downloadMarkdown, readMarkdown } from "./markdown";
import side from "./Sidebar.module.css";
import styles from "./App.module.css";

const quickSwitchShortcut = shortcutLabel("quickSwitch");
const readingShortcut = shortcutLabel("reading");
const FOCUS_MODE_KEY = "raasta-notes:focus-mode";
const MOBILE_QUERY = "(max-width: 720px)";
const isNarrow = () => window.matchMedia(MOBILE_QUERY).matches;

function readFocusMode() {
  try {
    return window.localStorage.getItem(FOCUS_MODE_KEY) === "1";
  } catch {
    return false;
  }
}

const topBtn =
  "h-[30px] min-w-[30px] gap-1.5 rounded-md border-0 bg-transparent px-[7px] text-[13px] font-medium whitespace-nowrap text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:size-[15px] [&_svg]:stroke-[1.75]";

const topIconBtn =
  "h-[30px] w-[30px] min-w-[30px] rounded-md border-0 bg-transparent p-0 text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:size-[15px] [&_svg]:stroke-[1.75]";

type DraftMeta = {
  noteId: string;
  title: string;
  status: DraftStatus;
};

function hasOpenModal() {
  return !!document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"]');
}

const emptyNote: Note = { id: "", title: "", content: "", createdAt: 0, updatedAt: 0, revision: 0 };
export function App() {
  const t = useT();
  const [updateApp, setUpdateApp] = useState<() => Promise<void>>();
  useEffect(
    () =>
      registerServiceWorker({
        onUpdateAvailable: (apply) => setUpdateApp(() => apply),
      }),
    [],
  );
  const [scope, filter] = useState(emptyScope);
  const [reading, read] = useState(false);
  const [focusMode, setFocusMode] = useState(readFocusMode);
  const [isMobile, setIsMobile] = useState(() => isNarrow());
  const [open, toggle] = useState(() => !isNarrow());

  useEffect(() => {
    try {
      if (focusMode) window.localStorage.setItem(FOCUS_MODE_KEY, "1");
      else window.localStorage.removeItem(FOCUS_MODE_KEY);
    } catch {
      // Ignore storage errors in restricted contexts.
    }
  }, [focusMode]);

  useEffect(() => {
    const mobile = window.matchMedia(MOBILE_QUERY);
    const onChange = () => {
      setIsMobile(mobile.matches);
      toggle(!mobile.matches);
    };
    mobile.addEventListener("change", onChange);
    return () => mobile.removeEventListener("change", onChange);
  }, []);

  const [note, select] = useState<Note>();
  const [error, setError] = useState(false);

  const [session, setSession] = useState<{ item: Bookmark; store: Store; initial: Snapshot }>();
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const entries = useLiveQuery(() => bookmarks.toArray());
  const observedActiveRef = useRef<string | null>(null);
  const removingActiveRef = useRef<string | null>(null);
  const recoveringActiveRef = useRef(false);

  const commitSession = useCallback((item: Bookmark, store: Store, initial: Snapshot, first: Note) => {
    sessionRef.current = { item, store, initial };
    setSession({ item, store, initial });
    filter(emptyScope);
    read(false);
    select(first);
    if (isNarrow()) toggle(false);
  }, []);

  const prepareWorkspace = useCallback(async (item: Bookmark) => {
    const store = await connect(item);
    const initial = await store.refresh();
    const first = initial.notes[0] ?? (store.kind === "browser" ? await store.create() : emptyNote);
    return { store, initial, first };
  }, []);

  async function activate(item: Bookmark, options?: WorkspaceActionOptions) {
    const { store, initial, first } = await prepareWorkspace(item);
    await options?.beforeCommit?.();
    observedActiveRef.current = null;
    commitSession(item, store, initial, first);
  }

  async function removeWorkspace(target: Bookmark, options?: WorkspaceActionOptions) {
    if (!isRemovableBrowserWorkspace(target)) return;
    const active = sessionRef.current;
    if (target.id !== active?.item.id) {
      await removeBrowserWorkspace(target);
      toast.success(t("Workspace deleted"));
      return;
    }
    const fallback = await prepareWorkspace(home);
    await options?.beforeCommit?.();
    removingActiveRef.current = target.id;
    observedActiveRef.current = null;
    releaseBrowserWorkspace(target.id);
    commitSession(home, fallback.store, fallback.initial, fallback.first);
    try {
      await removeBrowserWorkspace(target);
      toast.success(t("Workspace deleted"));
    } catch {
      toast.error(t("Could not delete workspace."));
    } finally {
      if (removingActiveRef.current === target.id) removingActiveRef.current = null;
    }
  }

  useEffect(() => {
    if (!entries || !session || !isRemovableBrowserWorkspace(session.item)) {
      observedActiveRef.current = null;
      return;
    }
    const activeId = session.item.id;
    if (entries.some((entry) => entry.id === activeId)) {
      observedActiveRef.current = activeId;
      return;
    }
    if (
      observedActiveRef.current !== activeId ||
      removingActiveRef.current === activeId ||
      recoveringActiveRef.current
    ) {
      return;
    }
    const next = fallbackWorkspaceAfterRemoval(session.item, activeId);
    if (!next) return;
    observedActiveRef.current = null;
    recoveringActiveRef.current = true;
    releaseBrowserWorkspace(activeId);
    void prepareWorkspace(next)
      .then((fallback) => {
        commitSession(next, fallback.store, fallback.initial, fallback.first);
        toast(t("Workspace was removed."));
      })
      .catch(() => {
        toast.error(t("Could not complete the action."));
      })
      .finally(() => {
        recoveringActiveRef.current = false;
      });
  }, [entries, session, prepareWorkspace, commitSession, t]);

  useEffect(() => {
    void activate(home)
      .then(() => {
        void requestPersistentStorage();
      })
      .catch(() => setError(true));
  }, []);
  if (!note || !session)
    return (
      <p
        role="status"
        className="m-0 flex min-h-dvh items-center justify-center bg-background px-4 font-sans text-sm text-muted-foreground"
      >
        {error
          ? t(
              isSecureContext()
                ? "Cannot open local storage. Check your browser storage permissions and reload."
                : "Notes requires HTTPS or localhost. Plain HTTP over a LAN address disables required browser features.",
            )
          : t("Opening notes…")}
      </p>
    );

  return (
    <>
      <Workspace
        key={session.item.id}
        {...session}
        activate={activate}
        removeWorkspace={removeWorkspace}
        {...{ scope, filter, reading, read, focusMode, setFocusMode, open, toggle, isMobile }}
        note={note}
        select={select}
        update={updateApp}
      />
      <Toaster />
    </>
  );
}

function Workspace({
  store,
  item,
  initial,
  activate,
  removeWorkspace,
  note,
  select,
  update,
  scope,
  filter,
  reading,
  read,
  focusMode,
  setFocusMode,
  open,
  toggle,
  isMobile,
}: {
  store: Store;
  item: Bookmark;
  initial: Snapshot;
  activate: (item: Bookmark, options?: WorkspaceActionOptions) => Promise<void>;
  removeWorkspace: (item: Bookmark, options?: WorkspaceActionOptions) => Promise<void>;
  scope: Scope;
  filter: (s: Scope) => void;
  reading: boolean;
  read: (v: boolean) => void;
  focusMode: boolean;
  setFocusMode: (v: boolean) => void;
  open: boolean;
  toggle: (v: boolean) => void;
  isMobile: boolean;
  note: Note;
  select: (note: Note) => void;
  update?: () => Promise<void>;
}) {
  const t = useT();
  const { dir, openSettings } = useContext(Preferences);

  const [snapshot, setSnapshot] = useState(initial);
  const [epoch, reset] = useState(0);
  useEffect(() => {
    const stop = store.subscribe(setSnapshot);
    return stop;
  }, [store]);
  const notes = snapshot.notes;
  const folders = snapshot.folders;
  const folderList = [...folders].sort((a, b) => a.name.localeCompare(b.name));
  const local = store.kind !== "browser";
  const tags = [...new Set(notes.flatMap((n) => n.tags ?? []))].sort();
  if (scope.tag && !tags.includes(scope.tag)) tags.push(scope.tag);
  const current = notes.find((n) => n.id === note.id) ?? note;

  const [error, setError] = useState("");
  const [switching, setSwitching] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [headerRevealed, setHeaderRevealed] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Note | null>(null);
  const { confirm: confirmDiscard, dialog: discardDialog } = useConfirmDialog();
  const [draftMeta, setDraftMeta] = useState<DraftMeta>({
    noteId: note.id,
    title: note.title,
    status: "saved",
  });

  const input = useRef<HTMLInputElement>(null);
  const headerHideTimerRef = useRef<number | null>(null);
  const draftRef = useRef<UseDraftResult | null>(null);
  const switchingRef = useRef(false);
  const renamingRef = useRef(false);
  const afterRenameRef = useRef<(() => Promise<Note | undefined>) | null>(null);
  const activeNoteRef = useRef(note);
  activeNoteRef.current = note;

  const onDraftMeta = useCallback((meta: DraftMeta) => {
    setDraftMeta((prev) =>
      prev.noteId === meta.noteId && prev.title === meta.title && prev.status === meta.status ? prev : meta,
    );
  }, []);

  const headerTitle = draftMeta.noteId === note.id ? draftMeta.title : note.title;
  const headerStatus = draftMeta.noteId === note.id ? draftMeta.status : "saved";

  if (!note.id) draftRef.current = null;
  // File moves change the path-backed id. Follow the active note exactly.
  const movedTo = useRef<string | undefined>(undefined);
  const controls = {
    folders: folderList,
    tags,
    store: local
      ? {
          ...store,
          move: async (id: string, parent: string) => {
            const result = await store.move(id, parent);
            if (result && result !== id) {
              remapPinnedNoteId(item.id, id, result);
              if (id === note.id) movedTo.current = result;
            }
            return result;
          },
        }
      : store,
    run: async (action: () => Promise<void>) => {
      setError("");
      try {
        if (!local) return await action();
        await change(async () => {
          movedTo.current = undefined;
          await action();
          if (!note.id) return;
          const next = await store.get(movedTo.current ?? note.id);
          if (next && (next.id !== note.id || next.content !== draftRef.current?.getContent())) {
            reset((v) => v + 1);
            return next;
          }
        });
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not organize notes.");
      }
    },
  };

  // Only clear a filter after seeing its folder disappear. A newly created
  // folder may still be missing from the live query for one render.
  const previousFolders = useRef(folders);
  useEffect(() => {
    if (
      folders &&
      scope.folder &&
      previousFolders.current?.some((f) => f.id === scope.folder) &&
      !folders.some((f) => f.id === scope.folder)
    )
      filter({ ...scope, folder: "" });
    previousFolders.current = folders;
  }, [folders, scope, filter]);

  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (matchesShortcut(e, "quickSwitch")) {
        if (!commandOpen && hasOpenModal()) return;
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) setCommandOpen((prev) => !prev);
        return;
      }
      if (matchesShortcut(e, "reading") && !hasOpenModal()) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) read(!reading);
      }
    }
    window.addEventListener("keydown", shortcut, true);
    return () => window.removeEventListener("keydown", shortcut, true);
  }, [commandOpen, reading, read]);

  async function add(title = "", content = "", folder = scope.folder) {
    const created = await store.create(title, content, folder, scope.tag ? [scope.tag] : []);
    filter({ ...scope, folder, closed: [], query: "" });
    read(false);
    return created;
  }

  async function change(
    action: () => Promise<Note | undefined>,
    leaveNote = false,
    options?: { rename?: boolean; skipFlush?: boolean },
  ) {
    if (switchingRef.current) {
      if (renamingRef.current && !options?.rename && leaveNote) {
        afterRenameRef.current = action;
      }
      return false;
    }
    switchingRef.current = true;
    renamingRef.current = !!options?.rename;
    setSwitching(true);
    setError("");
    let ok = false;
    try {
      const activeDraft = draftRef.current;
      if (!options?.skipFlush && activeDraft && !(await activeDraft.flush())) {
        if (
          !leaveNote ||
          !(await confirmDiscard({
            title: t("Discard unsaved edits?"),
            description: t("Unsaved edits. Discard and leave this note?"),
            confirmLabel: t("Discard"),
            variant: "destructive",
          }))
        )
          return false;
      }
      const next = await action();
      if (next) {
        activeNoteRef.current = next;
        select(next);
        if (isNarrow()) toggle(false);
      }
      ok = true;
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not complete the action.");
      return false;
    } finally {
      const wasRename = renamingRef.current;
      const queued = afterRenameRef.current;
      renamingRef.current = false;
      afterRenameRef.current = null;
      switchingRef.current = false;
      setSwitching(false);
      if (wasRename && ok && queued) {
        void change(queued, true, { skipFlush: true });
      }
    }
  }

  function handleOpenNote(target: Note) {
    if (target.id === activeNoteRef.current.id) {
      filter({ ...scope, folder: target.folderId ?? "" });
      if (isNarrow()) toggle(false);
      return;
    }
    void change(async () => {
      const next = await store.get(target.id);
      if (next) filter({ ...scope, folder: next.folderId ?? "" });
      return next;
    }, true);
  }

  function handleLink(href: string) {
    if (openExternalLink(href)) return;
    const target = linkedNote(href, note, snapshot, !local);
    if (target) handleOpenNote(target);
    else toast.error(t("Cannot open this link in the current workspace."));
  }

  function handleOpenSettings() {
    if (isMobile && open) {
      toggle(false);
      window.setTimeout(openSettings, 0);
      return;
    }
    openSettings();
  }

  function handleExport() {
    const activeDraft = draftRef.current;
    const title = activeDraft ? activeDraft.title : headerTitle;
    const content = activeDraft ? activeDraft.getContent() : note.content;
    downloadMarkdown(title, content);
    toast.success(t("Markdown exported"));
  }

  const [dropFolder, setDropFolder] = useState<string | null>(null);

  function handleImport(files: File[], folder = scope.folder) {
    if (store.kind === "file") {
      toast.error(t("Open the containing folder to manage files."));
      return;
    }
    void change(async () => {
      let last: Note | undefined;
      const failed: string[] = [];
      for (const file of files) {
        try {
          const data = await readMarkdown(file);
          last = await add(data.title, data.content, folder);
        } catch (error) {
          failed.push(file.name + " — " + t(error instanceof Error ? error.message : "Invalid file"));
        }
      }
      if (last)
        toast.success(t("Markdown imported") + (files.length > 1 ? " · " + (files.length - failed.length) : ""));
      if (failed.length) toast.error(t("Could not import files"), { description: failed.join(", ") });
      return last;
    }, true);
  }

  function handleFileDrag(event: DragEvent<HTMLDivElement>) {
    const transfer = event.dataTransfer;
    if (!transfer.types.includes("Files") || hasInternalDragType(transfer)) return;
    // Capture before the editor can insert the drop into the current document.
    event.preventDefault();
    event.stopPropagation();
    const target = event.target as Element;
    const folder =
      target.closest<HTMLElement>("[data-folder-group]")?.dataset.folderGroup ??
      (target.closest("[data-tree-root]") ? "" : (scope.folder ?? ""));
    if (event.type === "drop") {
      setDropFolder(null);
      if (!switchingRef.current) handleImport(Array.from(transfer.files), folder);
      return;
    }
    transfer.dropEffect = store.kind === "file" || switchingRef.current ? "none" : "copy";
    setDropFolder(folder);
  }

  function requestDeleteNote(target: Note) {
    if (!target.id || store.kind === "file") {
      setError("Open the containing folder to manage files.");
      return;
    }
    setPendingDelete(target);
  }

  async function confirmDeleteNote(target: Note) {
    const ok = await change(async () => {
      const active = target.id === note.id;
      const draft = draftRef.current;
      await store.remove(target, active && draft ? { title: draft.title, content: draft.getContent() } : undefined);
      if (!active) return;
      const list = await store.refresh();
      return list.notes[0] ?? (local ? emptyNote : await store.create());
    });
    if (ok) toast.success(t("Note deleted"));
  }

  async function reload(discard = false) {
    if (switchingRef.current) return;
    const message = local
      ? "Discard this draft and reload from disk?"
      : "Discard this draft and reload the latest version?";
    switchingRef.current = true;
    setSwitching(true);
    try {
      if (
        discard &&
        !(await confirmDiscard({
          title: t("Discard unsaved edits?"),
          description: t(message),
          confirmLabel: t("Discard"),
          variant: "destructive",
        }))
      )
        return;
      if (item.handle) await assertHandlePermission(item.handle);
      if (!discard && draftRef.current && !(await draftRef.current.flush())) return;
      const listing = await store.refresh();
      const next = listing.notes.find((n) => n.id === note.id) ?? listing.notes[0] ?? emptyNote;
      select(next);
      reset((v) => v + 1);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not complete the action.");
    } finally {
      switchingRef.current = false;
      setSwitching(false);
    }
  }
  useEffect(() => {
    if (local || !note.id || switching || switchingRef.current) return;
    let cancelled = false;
    async function check() {
      // The subscription can briefly lag behind a note this tab just created.
      const fresh = snapshot.notes.find((n) => n.id === note.id) ?? (await store.get(note.id));
      if (cancelled || switchingRef.current || !draftRef.current?.shouldReload(fresh?.revision)) return;
      select(fresh ?? snapshot.notes[0] ?? emptyNote);
      reset((v) => v + 1);
    }
    void check().catch(() => {
      if (!cancelled) setError("Could not complete the action.");
    });
    return () => {
      cancelled = true;
    };
  }, [store, snapshot, note.id, local, select, headerStatus, switching, epoch]);

  useEffect(() => {
    if (!local || !note.id) return;
    let cancelled = false;
    async function check() {
      if (document.hidden || switchingRef.current || draftRef.current?.status !== "saved") return;
      try {
        const fresh = await store.get(note.id);
        const draft = draftRef.current;
        if (
          !cancelled &&
          !switchingRef.current &&
          draft?.status === "saved" &&
          fresh &&
          draft.getContent() !== fresh.content
        ) {
          select(fresh);
          reset((v) => v + 1);
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Could not complete the action.");
      }
    }
    const timer = setInterval(check, 5000);
    window.addEventListener("focus", check);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener("focus", check);
    };
  }, [store, note, local, select]);
  const menu = (
    <WorkspaceMenu
      current={item}
      refresh={() => reload()}
      action={
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("Settings")}
              onClick={handleOpenSettings}
              className="h-9 w-9 shrink-0 rounded-md border-0 bg-transparent p-0 text-muted-foreground hover:bg-accent hover:text-foreground max-[721px]:min-h-[34px] max-[721px]:w-[34px] [&_svg]:size-4 [&_svg]:stroke-[1.7]"
            >
              <SettingsIcon aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top">{t("Settings")}</TooltipContent>
        </Tooltip>
      }
      activate={async (next, options) => {
        if (switchingRef.current) return;
        switchingRef.current = true;
        setSwitching(true);
        try {
          if (draftRef.current && !(await draftRef.current.flush())) {
            if (
              !(await confirmDiscard({
                title: t("Discard unsaved edits?"),
                description: t("Unsaved edits. Discard and switch workspaces?"),
                confirmLabel: t("Discard"),
                variant: "destructive",
              }))
            )
              return;
          }
          await activate(next, options);
        } finally {
          switchingRef.current = false;
          setSwitching(false);
        }
      }}
      remove={async (target, options) => {
        if (switchingRef.current) return;
        switchingRef.current = true;
        setSwitching(true);
        try {
          await removeWorkspace(target, options);
        } finally {
          switchingRef.current = false;
          setSwitching(false);
        }
      }}
    />
  );
  const sidebarContent = (
    <SidebarInner
      workspaceId={item.id}
      menu={menu}
      controls={controls}
      notes={notes}
      scope={scope}
      filter={filter}
      activeId={note.id}
      error={error}
      fileInputRef={input}
      onNewNote={(folderId) => void change(() => add("", "", folderId), true)}
      onOpenNote={handleOpenNote}
      onDeleteNote={requestDeleteNote}
      onImport={handleImport}
    />
  );

  const sidebarSide = dir === "rtl" ? "right" : "left";
  useEffect(() => {
    if (headerStatus === "saved") return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [headerStatus]);
  useEffect(() => {
    return () => {
      if (headerHideTimerRef.current !== null) {
        window.clearTimeout(headerHideTimerRef.current);
      }
    };
  }, []);

  function showFocusHeader() {
    if (headerHideTimerRef.current !== null) {
      window.clearTimeout(headerHideTimerRef.current);
      headerHideTimerRef.current = null;
    }
    setHeaderRevealed(true);
  }

  function scheduleHideFocusHeader() {
    if (headerHideTimerRef.current !== null) {
      window.clearTimeout(headerHideTimerRef.current);
    }
    headerHideTimerRef.current = window.setTimeout(() => {
      headerHideTimerRef.current = null;
      setHeaderRevealed(false);
    }, 180);
  }

  const showBannerError = (error && !open) || headerStatus === "conflict" || headerStatus === "error";
  const deleteTargetTitle = pendingDelete ? pendingDelete.title.trim() || t("Untitled") : "";

  return (
    <SidebarProvider
      onDragOverCapture={handleFileDrag}
      onDropCapture={handleFileDrag}
      onDragLeaveCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropFolder(null);
      }}
      onDragEndCapture={() => setDropFolder(null)}
      open={open}
      onOpenChange={toggle}
      isMobile={isMobile}
      side={sidebarSide}
      className={`${styles.shell} font-sans`}
    >
      {dropFolder !== null && (
        <div className="pointer-events-none fixed inset-2 z-[80] flex items-end justify-center rounded-lg border-2 border-dashed border-primary bg-primary/5 p-6">
          <div
            role="status"
            className="max-w-full truncate rounded-lg border border-border bg-popover px-4 py-2 text-sm text-popover-foreground shadow-md"
          >
            {store.kind === "file" ? (
              t("Open the containing folder to manage files.")
            ) : (
              <>
                {t("Drop to import Markdown")} ·{" "}
                <bdi>{folderPath(folderList, dropFolder) || (item.id === home.id ? t("Browser") : item.name)}</bdi>
              </>
            )}
          </div>
        </div>
      )}
      {!isMobile && <Sidebar>{sidebarContent}</Sidebar>}

      {isMobile && (
        <Sheet open={open} onOpenChange={toggle}>
          <SheetContent
            side={sidebarSide}
            onOpenAutoFocus={(e) => {
              e.preventDefault();
              document.querySelector<HTMLElement>('[data-slot="sheet-content"]')?.focus();
            }}
            dir={dir}
            asChild
            className="gap-2 overflow-auto px-2.5 pb-3 text-[13px]"
          >
            <aside>
              <SheetTitle className="sr-only">{t("Notes sidebar")}</SheetTitle>
              <SheetDescription className="sr-only">{t("Search notes")}</SheetDescription>
              {sidebarContent}
            </aside>
          </SheetContent>
        </Sheet>
      )}

      <main
        inert={switching}
        aria-busy={switching}
        className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background"
      >
        {focusMode && (
          <div
            data-focus-header-trigger=""
            aria-hidden="true"
            onMouseEnter={showFocusHeader}
            onMouseLeave={scheduleHideFocusHeader}
            className="absolute inset-x-0 top-0 z-30 h-3.5"
          />
        )}
        <header
          data-focus-hidden={focusMode && !headerRevealed ? "true" : undefined}
          onMouseEnter={focusMode ? showFocusHeader : undefined}
          onMouseLeave={focusMode ? scheduleHideFocusHeader : undefined}
          className={`flex min-h-[44px] shrink-0 items-center gap-0.5 border-0 border-b border-solid border-border px-3.5 py-1.5 text-muted-foreground transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none max-[721px]:px-2 ${
            focusMode
              ? headerRevealed
                ? "absolute inset-x-0 top-0 z-40 translate-y-0 bg-background/95 shadow-sm backdrop-blur-sm"
                : "pointer-events-none absolute inset-x-0 top-0 z-40 -translate-y-full bg-background/95 shadow-sm backdrop-blur-sm focus-within:pointer-events-auto focus-within:translate-y-0"
              : "relative bg-background"
          }`}
        >
          <Tooltip>
            <TooltipTrigger asChild>
              <SidebarTrigger aria-label={t("Toggle notes")} className={topIconBtn} />
            </TooltipTrigger>
            <TooltipContent side="bottom">{t("Toggle notes")}</TooltipContent>
          </Tooltip>

          <div className="hidden min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap px-2 text-[13px] min-[851px]:block">
            <bdi>{folderPath(folderList, current.folderId)}</bdi>
            {current.folderId ? " / " : ""}
            <bdi className="font-medium text-foreground">{headerTitle || t("Untitled")}</bdi>
          </div>

          <span
            role="status"
            className="ms-1.5 me-auto inline-flex min-w-0 items-center gap-[5px] overflow-hidden text-ellipsis whitespace-nowrap text-xs text-muted-foreground"
          >
            {headerStatus === "saved" && (
              <>
                <Check className="size-3.5 shrink-0 stroke-[1.75] text-primary" aria-hidden="true" />{" "}
                <span className="truncate">{t(local ? "On disk" : "Saved locally")}</span>
              </>
            )}
            {headerStatus === "saving" && <span className="truncate">{t("Saving…")}</span>}
          </span>

          <Separator
            orientation="vertical"
            className="mx-1.5 shrink-0 self-center bg-[color-mix(in_srgb,var(--ink)_24%,transparent)] data-[orientation=vertical]:h-4"
          />

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label={reading ? t("Edit note") : t("Reading view")}
                aria-keyshortcuts={shortcutLabel("reading", true)}
                onClick={() => read(!reading)}
                className={topIconBtn}
              >
                {reading ? <Pencil aria-hidden="true" /> : <BookOpen aria-hidden="true" />}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">
              {t("Toggle reading view")} (<bdi>{readingShortcut}</bdi>)
            </TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("Focus mode")}
                aria-pressed={focusMode}
                onClick={(e) => {
                  const next = !focusMode;
                  if (headerHideTimerRef.current !== null) {
                    window.clearTimeout(headerHideTimerRef.current);
                    headerHideTimerRef.current = null;
                  }
                  setFocusMode(next);
                  setHeaderRevealed(false);
                  if (next) {
                    e.currentTarget.blur();
                    if (reading) read(false);
                  }
                }}
                className={`${topIconBtn} ${
                  focusMode ? "bg-accent-soft text-primary hover:bg-accent-soft hover:text-primary" : ""
                }`}
              >
                <Focus aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">{t("Toggle focus mode")}</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("Quick switch")}
                aria-keyshortcuts={shortcutLabel("quickSwitch", true)}
                onClick={() => setCommandOpen(true)}
                className={topIconBtn}
              >
                <CommandIcon aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">
              {t("Quick switch")} (<bdi>{quickSwitchShortcut}</bdi>)
            </TooltipContent>
          </Tooltip>

          {update && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                void change(async () => {
                  await update();
                  return undefined;
                })
              }
              className={topBtn}
            >
              {t("Update app")}
            </Button>
          )}

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                disabled={!note.id}
                aria-label={t("Export Markdown")}
                onClick={handleExport}
                className={topIconBtn}
              >
                <Download aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">{t("Export Markdown")}</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                disabled={!note.id || store.kind === "file"}
                aria-label={t("Delete note")}
                onClick={() => requestDeleteNote(current)}
                className={`${topIconBtn} hover:text-destructive`}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">{t("Delete note")}</TooltipContent>
          </Tooltip>
        </header>

        {!!snapshot.skippedFiles?.length && (
          <div
            role="status"
            className="max-h-24 shrink-0 overflow-auto border-b border-solid border-border px-4 py-2 text-[13px] break-words text-muted-foreground"
          >
            {t("Some Markdown files were skipped.")} <bdi>{snapshot.skippedFiles.join(", ")}</bdi>
          </div>
        )}

        {showBannerError && (
          <div
            role="alert"
            className="shrink-0 border-0 border-b border-solid border-destructive/40 bg-destructive/10 px-4 py-2 text-[13px] leading-[1.4] text-foreground"
          >
            {(headerStatus !== "conflict" && t(error)) ||
              (headerStatus === "conflict"
                ? t(
                    local
                      ? "File changed on disk. Export your draft and reload from disk."
                      : "Changed in another tab. Export your draft before reloading.",
                  )
                : t("Save failed. Export your draft to keep a copy."))}
            {(local || headerStatus === "conflict") && (
              <Button variant="outline" size="sm" onClick={() => reload(true)}>
                {t(local ? "Reload from disk" : "Reload latest version")}
              </Button>
            )}
          </div>
        )}

        {!note.id ? (
          <div className="m-auto p-5">
            <Button onClick={() => change(() => add(), true)}>{t("New note")}</Button>
          </div>
        ) : (
          <DocumentSurface
            onLink={handleLink}
            rename={
              store.kind === "directory"
                ? (name) =>
                    change(
                      async () => {
                        const renamed = await store.rename!(note, name);
                        if (renamed.id !== note.id) remapPinnedNoteId(item.id, note.id, renamed.id);
                        return renamed;
                      },
                      false,
                      { rename: true },
                    )
                : undefined
            }
            key={note.id + ":" + epoch}
            note={note}
            current={current}
            controls={controls}
            reading={reading}
            focusMode={focusMode}
            switching={switching}
            draftRef={draftRef}
            onDraftMeta={onDraftMeta}
          />
        )}
      </main>

      <QuickSwitchCommand
        open={commandOpen}
        onOpenChange={setCommandOpen}
        dir={dir}
        notes={notes}
        folders={folderList}
        activeId={note.id}
        reading={reading}
        focusMode={focusMode}
        onSelectNote={handleOpenNote}
        onNewNote={() => void change(() => add(), true)}
        onToggleReading={() => read(!reading)}
        onToggleFocus={() => {
          const next = !focusMode;
          setFocusMode(next);
          setHeaderRevealed(false);
          if (next && reading) read(false);
        }}
        onToggleSidebar={() => toggle(!open)}
        onExport={handleExport}
        onOpenSettings={handleOpenSettings}
      />

      <AlertDialogPrimitive.Root
        open={pendingDelete !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setPendingDelete(null);
        }}
      >
        <AlertDialogPrimitive.Portal>
          <AlertDialogPrimitive.Overlay data-slot="alert-dialog-overlay" className="fixed inset-0 z-50 bg-black/40" />
          <AlertDialogPrimitive.Content
            data-slot="alert-dialog-content"
            dir={dir}
            className="fixed top-1/2 left-1/2 z-50 grid w-[min(420px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-[12px] border border-solid border-border bg-popover p-5 font-sans text-popover-foreground shadow-[0_20px_54px_-14px_rgb(0_0_0_/_0.3)] outline-none"
          >
            <div className="grid gap-1.5 text-start">
              <AlertDialogPrimitive.Title className="text-[15px] font-semibold tracking-[-0.01em] text-foreground">
                {t("Delete note?")}
              </AlertDialogPrimitive.Title>
              <AlertDialogPrimitive.Description className="text-[13px] leading-[1.55] text-muted-foreground">
                {local ? (
                  t("Move this file to .raasta-trash?")
                ) : pendingDelete && pendingDelete.id !== note.id ? (
                  <>
                    {t("This note will be permanently deleted from this device:")}{" "}
                    <bdi className="font-medium text-foreground">{deleteTargetTitle}</bdi>
                  </>
                ) : (
                  t("This note will be permanently deleted from this device.")
                )}
              </AlertDialogPrimitive.Description>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <AlertDialogPrimitive.Cancel asChild>
                <Button variant="outline" size="sm">
                  {t("Cancel")}
                </Button>
              </AlertDialogPrimitive.Cancel>
              <AlertDialogPrimitive.Action asChild>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    const target = pendingDelete;
                    setPendingDelete(null);
                    if (target) void confirmDeleteNote(target);
                  }}
                >
                  {t("Delete")}
                </Button>
              </AlertDialogPrimitive.Action>
            </div>
          </AlertDialogPrimitive.Content>
        </AlertDialogPrimitive.Portal>
      </AlertDialogPrimitive.Root>
      {discardDialog}
    </SidebarProvider>
  );
}

function SidebarInner({
  workspaceId,
  menu,
  controls,
  notes,
  scope,
  filter,
  activeId,
  error,
  fileInputRef,
  onNewNote,
  onOpenNote,
  onDeleteNote,
  onImport,
}: {
  workspaceId: string;
  menu: React.ReactNode;
  controls: {
    folders: Folder[];
    tags: string[];
    store: Store;
    run: (action: () => Promise<void>) => Promise<void>;
  };
  notes: Note[];
  scope: Scope;
  filter: (s: Scope) => void;
  activeId: string;
  error: string;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onNewNote: (folderId?: string) => void;
  onOpenNote: (note: Note) => void;
  onDeleteNote: (note: Note) => void;
  onImport: (files: File[]) => void;
}) {
  const t = useT();
  const { icon } = useContext(Preferences);
  const explorerProps = {
    workspaceId,
    ...controls,
    notes,
    scope,
    filter,
    active: activeId,
    newNote: (id: string) => onNewNote(id),
    openNote: onOpenNote,
    onDeleteNote,
  };

  return (
    <>
      <SidebarHeader className="gap-2">
        <div className="flex min-h-[44px] items-center gap-[7px] px-[5px] font-[650] text-sidebar-foreground">
          <img width="23" src={icon} alt="" className="w-[23px] shrink-0" />
          <span className="truncate">{t("Raasta Notes")}</span>
        </div>

        <Button
          variant="outline"
          size="sm"
          disabled={controls.store.kind === "file"}
          onClick={() => onNewNote()}
          className="h-[34px] w-full shrink-0 justify-center gap-[7px] rounded-md border border-solid border-border bg-background px-2.5 py-[7px] text-[13px] font-[550] text-foreground shadow-none hover:bg-accent hover:text-foreground [&_svg]:size-4 [&_svg]:stroke-[1.7]"
        >
          <Plus aria-hidden="true" />
          {t("New note")}
        </Button>

        <label className="flex shrink-0 items-center gap-[7px] rounded-md border border-solid border-border bg-background px-2.5 py-[7px] text-muted-foreground focus-within:border-primary">
          <Search className="size-4 shrink-0 stroke-[1.7]" aria-hidden="true" />
          <Input
            type="search"
            placeholder={t("Search notes")}
            value={scope.query}
            onChange={(e) => filter({ ...scope, query: e.target.value })}
            className={`${side.searchInput} h-auto min-w-0 flex-1 rounded-none border-0 bg-transparent p-0 text-[13px] text-foreground shadow-none placeholder:text-muted-foreground focus-visible:ring-0`}
          />
        </label>
      </SidebarHeader>

      <SidebarContent>
        <Explorer {...explorerProps} />
      </SidebarContent>

      <SidebarFooter>
        {error && (
          <div
            role="alert"
            className="shrink-0 rounded-md border border-solid border-destructive/40 bg-destructive/10 px-3 py-2 text-[13px] leading-[1.4] text-foreground"
          >
            {t(error)}
          </div>
        )}
        <input
          hidden
          type="file"
          multiple
          accept=".md,.markdown,.txt"
          ref={fileInputRef}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            if (files.length) onImport(files);
          }}
        />
        <Button
          variant="ghost"
          size="sm"
          disabled={controls.store.kind === "file"}
          onClick={() => fileInputRef.current?.click()}
          className="h-auto w-full shrink-0 justify-start gap-[7px] rounded-[5px] border-0 bg-transparent px-[7px] py-[5px] text-start text-[13px] font-normal text-muted-foreground hover:bg-accent hover:text-foreground max-[721px]:min-h-[34px] [&_svg]:size-4 [&_svg]:stroke-[1.7]"
        >
          <FileUp aria-hidden="true" />
          {t("Import Markdown")}
        </Button>
        {menu}
      </SidebarFooter>
    </>
  );
}

function DocumentSurface({
  onLink,
  rename,
  note,
  current,
  controls,
  reading,
  focusMode,
  switching,
  draftRef,
  onDraftMeta,
}: {
  note: Note;
  current: Note;
  controls: {
    folders: Folder[];
    tags: string[];
    store: Store;
    run: (action: () => Promise<void>) => Promise<void>;
  };
  reading: boolean;
  focusMode: boolean;
  switching: boolean;
  onLink: (href: string) => void;
  rename?: TitleRenameFn;
  draftRef: RefObject<UseDraftResult | null>;
  onDraftMeta: (meta: DraftMeta) => void;
}) {
  const t = useT();
  const lang = useContext(LanguageContext);
  const { dark, dir, mermaidStyle } = useContext(Preferences);
  const draft = useDraft(note, controls.store.save);
  const titleInput = useTitleRename({
    title: draft.title,
    rename,
    onDraftChange: draft.setTitle,
    onDraftRevert: () => {
      void draft.flush();
    },
  });
  // Keep the editor mounted while the workspace snapshot changes.
  const linkHandler = useRef(onLink);
  linkHandler.current = onLink;
  const openLink = useCallback((href: string) => linkHandler.current(href), []);

  // Keep synchronous ref updated for header actions, switching, and deletion.
  draftRef.current = draft;

  useEffect(() => {
    onDraftMeta({ noteId: note.id, title: draft.title, status: draft.status });
  }, [note.id, draft.title, draft.status, onDraftMeta]);

  return (
    <ScrollArea
      className="min-h-0 min-w-0 flex-1 bg-background"
      viewportClassName="overscroll-y-contain [&>div]:!flex [&>div]:min-h-full [&>div]:!w-full [&>div]:!min-w-0 [&>div]:flex-col"
    >
      <div className={`${styles.document} flex min-h-full min-w-0 flex-1 flex-col bg-background`}>
        {reading || controls.store.kind === "file" ? (
          <h1 className={styles.title} dir="auto">
            {draft.title || t("Untitled")}
          </h1>
        ) : (
          <Input
            className={`${styles.title} h-auto rounded-none border-0 bg-transparent p-0 shadow-none focus-visible:ring-0`}
            dir="auto"
            disabled={switching}
            aria-label={t("Note title")}
            placeholder={t("Untitled")}
            {...titleInput}
          />
        )}
        {!reading && (
          <div className={styles.metadata}>
            <Metadata {...controls} note={current} />
          </div>
        )}
        <RaastaEditor
          onOpenLink={openLink}
          style={{ display: reading ? "none" : undefined }}
          className={styles.editor}
          theme={dark ? "dark" : "light"}
          mermaidStyle={mermaidStyle}
          locale={lang}
          uiDir={dir}
          contentLanguage={lang === "fa" ? "fa-IR" : "en"}
          format="md"
          preset={focusMode ? "obsidian" : "cms"}
          mode="wysiwyg"
          chrome={
            focusMode
              ? { toolbar: "none", statusBar: false, modeSwitcher: false, blockHandles: true }
              : { toolbar: "compact", statusBar: false, modeSwitcher: true, blockHandles: false }
          }
          layout={{ height: "100%", minHeight: "0" }}
          defaultValue={note.content}
          onChange={draft.setContent}
          placeholder={t("Start writing…")}
        />
        {reading && <Reading onLink={openLink} content={draft.getContent()} />}
      </div>
    </ScrollArea>
  );
}

function QuickSwitchCommand({
  open,
  onOpenChange,
  dir,
  notes,
  folders,
  activeId,
  reading,
  focusMode,
  onSelectNote,
  onNewNote,
  onToggleReading,
  onToggleFocus,
  onToggleSidebar,
  onExport,
  onOpenSettings,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dir: "ltr" | "rtl";
  notes: Note[];
  folders: Folder[];
  activeId: string;
  reading: boolean;
  focusMode: boolean;
  onSelectNote: (note: Note) => void;
  onNewNote: () => void;
  onToggleReading: () => void;
  onToggleFocus: () => void;
  onToggleSidebar: () => void;
  onExport: () => void;
  onOpenSettings: () => void;
}) {
  const t = useT();

  function runAndClose(fn: () => void) {
    onOpenChange(false);
    fn();
  }

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      dir={dir}
      title={t("Quick switch")}
      description={t("Search notes and commands")}
    >
      <CommandInput placeholder={t("Jump to note or command…")} />
      <CommandList>
        <CommandEmpty>{t("No notes found.")}</CommandEmpty>
        <CommandGroup heading={t("Notes")}>
          {notes.map((n) => {
            const title = n.title.trim() || t("Untitled");
            const folder = folderPath(folders, n.folderId);
            const isCurrent = n.id === activeId;
            return (
              <CommandItem
                key={n.id}
                value={`${title} ${folder} ${n.id}`}
                keywords={[title, folder, ...(n.tags ?? []), n.content.slice(0, 200)]}
                onSelect={() => runAndClose(() => onSelectNote(n))}
              >
                <FileText aria-hidden="true" />
                <div className="flex min-w-0 flex-1 items-baseline gap-2">
                  <bdi className="truncate font-medium">{title}</bdi>
                  {folder && <bdi className="truncate text-xs text-muted-foreground">{folder}</bdi>}
                </div>
                {isCurrent && (
                  <span className="ms-auto shrink-0 rounded bg-accent-soft px-1.5 py-0.5 text-[11px] font-medium text-primary">
                    {t("Current")}
                  </span>
                )}
              </CommandItem>
            );
          })}
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading={t("Actions")}>
          <CommandItem onSelect={() => runAndClose(onNewNote)}>
            <Plus aria-hidden="true" />
            <span>{t("Create a new note")}</span>
          </CommandItem>
          <CommandItem onSelect={() => runAndClose(onToggleReading)}>
            {reading ? <Pencil aria-hidden="true" /> : <BookOpen aria-hidden="true" />}
            <span>{reading ? t("Edit note") : t("Toggle reading view")}</span>
            <CommandShortcut dir="ltr">{readingShortcut}</CommandShortcut>
          </CommandItem>
          <CommandItem onSelect={() => runAndClose(onToggleFocus)}>
            <Focus aria-hidden="true" />
            <span>{focusMode ? t("Exit focus mode") : t("Toggle focus mode")}</span>
          </CommandItem>
          <CommandItem onSelect={() => runAndClose(onToggleSidebar)}>
            <PanelLeft aria-hidden="true" />
            <span>{t("Toggle notes")}</span>
          </CommandItem>
          <CommandItem onSelect={() => runAndClose(onExport)}>
            <Download aria-hidden="true" />
            <span>{t("Export Markdown")}</span>
          </CommandItem>
          <CommandItem onSelect={() => runAndClose(onOpenSettings)}>
            <SettingsIcon aria-hidden="true" />
            <span>{t("Open settings")}</span>
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
