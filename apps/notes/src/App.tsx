import {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type RefObject,
} from 'react'
import { hasInternalDragType } from './explorer-dnd'
import { WorkspaceMenu } from './WorkspaceMenu'
import { home, connect, type Bookmark } from './storage/registry'
import type { Store, Snapshot } from './storage/store'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { RaastaEditor } from '@raasta/react'
import { AlertDialog as AlertDialogPrimitive } from 'radix-ui'
import { toast } from 'sonner'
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
} from 'lucide-react'
import { LanguageContext, useT } from './i18n'
import { useWorkspaceT } from './workspace-labels'
import { Preferences } from './Settings'
import { Explorer } from './Explorer'
import { Metadata } from './Organize'
import { emptyScope, folderPath, type Folder, type Scope } from './organization'
import { Reading } from './Reading'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarProvider,
  SidebarTrigger,
} from '@/components/ui/sidebar'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from '@/components/ui/command'
import { Toaster } from '@/components/ui/sonner'
import type { Note } from './db'
import { useDraft, type DraftStatus, type UseDraftResult } from './useDraft'
import { downloadMarkdown, readMarkdown } from './markdown'
import side from './Sidebar.module.css'
import styles from './App.module.css'

const shortcutModifier = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+'
const FOCUS_MODE_KEY = 'raasta-notes:focus-mode'
const MOBILE_QUERY = '(max-width: 720px)'
const isNarrow = () => window.matchMedia(MOBILE_QUERY).matches

function readFocusMode() {
  try {
    return window.localStorage.getItem(FOCUS_MODE_KEY) === '1'
  } catch {
    return false
  }
}

const topBtn =
  'h-[30px] min-w-[30px] gap-1.5 rounded-md border-0 bg-transparent px-[7px] text-[13px] font-medium whitespace-nowrap text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:size-[15px] [&_svg]:stroke-[1.75]'

const topIconBtn =
  'h-[30px] w-[30px] min-w-[30px] rounded-md border-0 bg-transparent p-0 text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:size-[15px] [&_svg]:stroke-[1.75]'

type DraftMeta = {
  noteId: string
  title: string
  status: DraftStatus
}

function hasOpenModal() {
  return !!document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"]')
}

const emptyNote: Note = { id: '', title: '', content: '', createdAt: 0, updatedAt: 0, revision: 0 }
export function App() {
  const t = useT()
  const {
    needRefresh: [update],
    updateServiceWorker,
  } = useRegisterSW()
  const [scope, filter] = useState(emptyScope)
  const [reading, read] = useState(false)
  const [focusMode, setFocusMode] = useState(readFocusMode)
  const [isMobile, setIsMobile] = useState(() => isNarrow())
  const [open, toggle] = useState(() => !isNarrow())

  useEffect(() => {
    try {
      if (focusMode) window.localStorage.setItem(FOCUS_MODE_KEY, '1')
      else window.localStorage.removeItem(FOCUS_MODE_KEY)
    } catch {
      // Ignore storage errors in restricted contexts.
    }
  }, [focusMode])

  useEffect(() => {
    const mobile = window.matchMedia(MOBILE_QUERY)
    const onChange = () => {
      setIsMobile(mobile.matches)
      toggle(!mobile.matches)
    }
    mobile.addEventListener('change', onChange)
    return () => mobile.removeEventListener('change', onChange)
  }, [])

  const [note, select] = useState<Note>()
  const [error, setError] = useState(false)

  const [session, setSession] = useState<{ item: Bookmark; store: Store; initial: Snapshot }>()
  async function activate(item: Bookmark) {
    const store = await connect(item)
    const initial = await store.refresh()
    const first = initial.notes[0] ?? (store.kind === 'browser' ? await store.create() : emptyNote)
    setSession({ item, store, initial })
    filter(emptyScope)
    read(false)
    select(first)
    if (isNarrow()) toggle(false)
  }
  useEffect(() => {
    void activate(home).catch(() => setError(true))
  }, [])
  if (!note || !session)
    return (
      <p
        role="status"
        className="m-0 flex min-h-dvh items-center justify-center bg-background px-4 font-sans text-sm text-muted-foreground"
      >
        {error
          ? t('Cannot open local storage. Check your browser storage permissions and reload.')
          : t('Opening notes…')}
      </p>
    )

  return (
    <>
      <Workspace
        key={session.item.id}
        {...session}
        activate={activate}
        {...{ scope, filter, reading, read, focusMode, setFocusMode, open, toggle, isMobile }}
        note={note}
        select={select}
        update={update ? () => updateServiceWorker(true) : undefined}
      />
      <Toaster />
    </>
  )
}

function Workspace({
  store,
  item,
  initial,
  activate,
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
  store: Store
  item: Bookmark
  initial: Snapshot
  activate: (item: Bookmark) => Promise<void>
  scope: Scope
  filter: (s: Scope) => void
  reading: boolean
  read: (v: boolean) => void
  focusMode: boolean
  setFocusMode: (v: boolean) => void
  open: boolean
  toggle: (v: boolean) => void
  isMobile: boolean
  note: Note
  select: (note: Note) => void
  update?: () => Promise<void>
}) {
  const t = useT()
  const w = useWorkspaceT()
  const { dir, openSettings } = useContext(Preferences)

  const [snapshot, setSnapshot] = useState(initial)
  const [epoch, reset] = useState(0)
  useEffect(() => {
    const stop = store.subscribe(setSnapshot)
    return stop
  }, [store])
  const notes = snapshot.notes
  const folders = snapshot.folders
  const folderList = [...folders].sort((a, b) => a.name.localeCompare(b.name))
  const local = store.kind !== 'browser'
  const tags = [...new Set(notes.flatMap((n) => n.tags ?? []))].sort()
  if (scope.tag && !tags.includes(scope.tag)) tags.push(scope.tag)
  const current = notes.find((n) => n.id === note.id) ?? note

  const [error, setError] = useState('')
  const [switching, setSwitching] = useState(false)
  const [commandOpen, setCommandOpen] = useState(false)
  const [headerRevealed, setHeaderRevealed] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<Note | null>(null)
  const [draftMeta, setDraftMeta] = useState<DraftMeta>({
    noteId: note.id,
    title: note.title,
    status: 'saved',
  })

  const input = useRef<HTMLInputElement>(null)
  const headerHideTimerRef = useRef<number | null>(null)
  const draftRef = useRef<UseDraftResult | null>(null)
  const switchingRef = useRef(false)
  const activeNoteRef = useRef(note)
  activeNoteRef.current = note

  const onDraftMeta = useCallback((meta: DraftMeta) => {
    setDraftMeta((prev) =>
      prev.noteId === meta.noteId && prev.title === meta.title && prev.status === meta.status
        ? prev
        : meta,
    )
  }, [])

  const headerTitle = draftMeta.noteId === note.id ? draftMeta.title : note.title
  const headerStatus = draftMeta.noteId === note.id ? draftMeta.status : 'saved'

  if (!note.id) draftRef.current = null
  // File moves change the path-backed id. Follow the active note exactly.
  const movedTo = useRef<string | undefined>(undefined)
  const controls = {
    folders: folderList,
    tags,
    store: local
      ? {
          ...store,
          move: async (id: string, parent: string) => {
            const result = await store.move(id, parent)
            if (id === note.id && result) movedTo.current = result
          },
        }
      : store,
    run: async (action: () => Promise<void>) => {
      setError('')
      try {
        if (!local) return await action()
        await change(async () => {
          movedTo.current = undefined
          await action()
          if (!note.id) return
          const next = await store.get(movedTo.current ?? note.id)
          if (next && (next.id !== note.id || next.content !== draftRef.current?.getContent())) {
            reset((v) => v + 1)
            return next
          }
        })
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not organize notes.')
      }
    },
  }

  // Only clear a filter after seeing its folder disappear. A newly created
  // folder may still be missing from the live query for one render.
  const previousFolders = useRef(folders)
  useEffect(() => {
    if (
      folders &&
      scope.folder &&
      previousFolders.current?.some((f) => f.id === scope.folder) &&
      !folders.some((f) => f.id === scope.folder)
    )
      filter({ ...scope, folder: '' })
    previousFolders.current = folders
  }, [folders, scope, filter])

  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      const key = e.key.toLowerCase()
      if ((e.ctrlKey || e.metaKey) && !e.altKey && key === 'k') {
        if (!commandOpen && hasOpenModal()) return
        e.preventDefault()
        setCommandOpen((prev) => !prev)
        return
      }
      if (hasOpenModal()) return
      if ((e.ctrlKey || e.metaKey) && !e.altKey && key === 'e') {
        e.preventDefault()
        read(!reading)
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [commandOpen, reading, read])

  async function add(title = '', content = '', folder = scope.folder) {
    const created = await store.create(title, content, folder, scope.tag ? [scope.tag] : [])
    filter({ ...scope, folder, closed: [], query: '' })
    read(false)
    return created
  }

  async function change(action: () => Promise<Note | undefined>) {
    if (switchingRef.current) return false
    switchingRef.current = true
    setSwitching(true)
    setError('')
    try {
      const activeDraft = draftRef.current
      if (activeDraft && !(await activeDraft.flush())) return false
      const next = await action()
      if (next) {
        select(next)
        if (isNarrow()) toggle(false)
      }
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not complete the action.')
      return false
    } finally {
      switchingRef.current = false
      setSwitching(false)
    }
  }

  function handleOpenNote(target: Note) {
    filter({ ...scope, folder: target.folderId ?? '' })
    if (isNarrow()) toggle(false)
    if (target.id !== activeNoteRef.current.id) {
      void change(() => store.get(target.id))
    }
  }

  function handleOpenSettings() {
    if (isMobile && open) {
      toggle(false)
      window.setTimeout(openSettings, 0)
      return
    }
    openSettings()
  }

  function handleExport() {
    const activeDraft = draftRef.current
    const title = activeDraft ? activeDraft.title : headerTitle
    const content = activeDraft ? activeDraft.getContent() : note.content
    downloadMarkdown(title, content)
    toast.success(w('Markdown exported'))
  }

  const [dropFolder, setDropFolder] = useState<string | null>(null)

  function handleImport(files: File[], folder = scope.folder) {
    if (store.kind === 'file') {
      toast.error(t('Open the containing folder to manage files.'))
      return
    }
    void change(async () => {
      let last: Note | undefined
      const failed: string[] = []
      for (const file of files) {
        try {
          const data = await readMarkdown(file)
          last = await add(data.title, data.content, folder)
        } catch (error) {
          failed.push(file.name + ' — ' + t(error instanceof Error ? error.message : 'Invalid file'))
        }
      }
      if (last)
        toast.success(
          w('Markdown imported') + (files.length > 1 ? ' · ' + (files.length - failed.length) : ''),
        )
      if (failed.length) toast.error(w('Could not import files'), { description: failed.join(', ') })
      return last
    })
  }

  function handleFileDrag(event: DragEvent<HTMLDivElement>) {
    const transfer = event.dataTransfer
    if (!transfer.types.includes('Files') || hasInternalDragType(transfer)) return
    // Capture before the editor can insert the drop into the current document.
    event.preventDefault()
    event.stopPropagation()
    const target = event.target as Element
    const folder =
      target.closest<HTMLElement>('[data-folder-group]')?.dataset.folderGroup ??
      (target.closest('[data-tree-root]') ? '' : (scope.folder ?? ''))
    if (event.type === 'drop') {
      setDropFolder(null)
      if (!switchingRef.current) handleImport(Array.from(transfer.files), folder)
      return
    }
    transfer.dropEffect = store.kind === 'file' || switchingRef.current ? 'none' : 'copy'
    setDropFolder(folder)
  }

  function requestDeleteNote(target: Note) {
    if (!target.id || store.kind === 'file') {
      setError('Open the containing folder to manage files.')
      return
    }
    setPendingDelete(target)
  }

  async function confirmDeleteNote(target: Note) {
    const ok = await change(async () => {
      const active = target.id === note.id
      const draft = draftRef.current
      await store.remove(
        target,
        active && draft ? { title: draft.title, content: draft.getContent() } : undefined,
      )
      if (!active) return
      const list = await store.refresh()
      return list.notes[0] ?? (local ? emptyNote : await store.create())
    })
    if (ok) toast.success(w('Note deleted'))
  }

  async function reload(discard = false) {
    if (switchingRef.current) return
    if (discard && !confirm(t('Discard this draft and reload from disk?'))) return
    switchingRef.current = true
    setSwitching(true)
    try {
      if (item.handle && (await item.handle.requestPermission({ mode: 'readwrite' })) !== 'granted')
        throw new Error('Folder or file access denied.')
      if (!discard && draftRef.current && !(await draftRef.current.flush())) return
      const listing = await store.refresh()
      const next = listing.notes.find((n) => n.id === note.id) ?? listing.notes[0] ?? emptyNote
      select(next)
      reset((v) => v + 1)
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not complete the action.')
    } finally {
      switchingRef.current = false
      setSwitching(false)
    }
  }
  useEffect(() => {
    if (!local || !note.id) return
    let cancelled = false
    async function check() {
      if (document.hidden || switchingRef.current || draftRef.current?.status !== 'saved') return
      try {
        const fresh = await store.get(note.id)
        const draft = draftRef.current
        if (
          !cancelled &&
          !switchingRef.current &&
          draft?.status === 'saved' &&
          fresh &&
          draft.getContent() !== fresh.content
        ) {
          select(fresh)
          reset((v) => v + 1)
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not complete the action.')
      }
    }
    const timer = setInterval(check, 5000)
    window.addEventListener('focus', check)
    return () => {
      cancelled = true
      clearInterval(timer)
      window.removeEventListener('focus', check)
    }
  }, [store, note, local, select])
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
              aria-label={t('Settings')}
              onClick={handleOpenSettings}
              className="h-9 w-9 shrink-0 rounded-md border-0 bg-transparent p-0 text-muted-foreground hover:bg-accent hover:text-foreground max-[721px]:min-h-[34px] max-[721px]:w-[34px] [&_svg]:size-4 [&_svg]:stroke-[1.7]"
            >
              <SettingsIcon aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top">{t('Settings')}</TooltipContent>
        </Tooltip>
      }
      activate={async (next) => {
        if (switchingRef.current) return
        switchingRef.current = true
        setSwitching(true)
        try {
          if (draftRef.current && !(await draftRef.current.flush())) {
            if (!confirm(t('Unsaved edits. Discard and switch workspaces?'))) return
          }
          await activate(next)
        } finally {
          switchingRef.current = false
          setSwitching(false)
        }
      }}
    />
  )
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
      onNewNote={(folderId) => void change(() => add('', '', folderId))}
      onOpenNote={handleOpenNote}
      onDeleteNote={requestDeleteNote}
      onImport={handleImport}
    />
  )

  const sidebarSide = dir === 'rtl' ? 'right' : 'left'
  useEffect(() => {
    if (headerStatus === 'saved') return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [headerStatus])
  useEffect(() => {
    return () => {
      if (headerHideTimerRef.current !== null) {
        window.clearTimeout(headerHideTimerRef.current)
      }
    }
  }, [])

  function showFocusHeader() {
    if (headerHideTimerRef.current !== null) {
      window.clearTimeout(headerHideTimerRef.current)
      headerHideTimerRef.current = null
    }
    setHeaderRevealed(true)
  }

  function scheduleHideFocusHeader() {
    if (headerHideTimerRef.current !== null) {
      window.clearTimeout(headerHideTimerRef.current)
    }
    headerHideTimerRef.current = window.setTimeout(() => {
      headerHideTimerRef.current = null
      setHeaderRevealed(false)
    }, 180)
  }

  const showBannerError = (error && !open) || headerStatus === 'conflict' || headerStatus === 'error'
  const deleteTargetTitle = pendingDelete ? pendingDelete.title.trim() || t('Untitled') : ''

  return (
    <SidebarProvider
      onDragOverCapture={handleFileDrag}
      onDropCapture={handleFileDrag}
      onDragLeaveCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropFolder(null)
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
            {store.kind === 'file' ? (
              t('Open the containing folder to manage files.')
            ) : (
              <>
                {w('Drop to import Markdown')} ·{' '}
                <bdi>
                  {folderPath(folderList, dropFolder) ||
                    (item.id === home.id ? t('Browser') : item.name)}
                </bdi>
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
              e.preventDefault()
              document.querySelector<HTMLElement>('[data-slot="sheet-content"]')?.focus()
            }}
            dir={dir}
            asChild
            className="gap-2 overflow-auto px-2.5 pb-3 text-[13px]"
          >
            <aside>
              <SheetTitle className="sr-only">{w('Notes sidebar')}</SheetTitle>
              <SheetDescription className="sr-only">{t('Search notes')}</SheetDescription>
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
          data-focus-hidden={focusMode && !headerRevealed ? 'true' : undefined}
          onMouseEnter={focusMode ? showFocusHeader : undefined}
          onMouseLeave={focusMode ? scheduleHideFocusHeader : undefined}
          className={`flex min-h-[44px] shrink-0 items-center gap-0.5 border-0 border-b border-solid border-border px-3.5 py-1.5 text-muted-foreground transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none max-[721px]:px-2 ${
            focusMode
              ? headerRevealed
                ? 'absolute inset-x-0 top-0 z-40 translate-y-0 bg-background/95 shadow-sm backdrop-blur-sm'
                : 'pointer-events-none absolute inset-x-0 top-0 z-40 -translate-y-full bg-background/95 shadow-sm backdrop-blur-sm focus-within:pointer-events-auto focus-within:translate-y-0'
              : 'relative bg-background'
          }`}
        >
          <Tooltip>
            <TooltipTrigger asChild>
              <SidebarTrigger aria-label={t('Toggle notes')} className={topIconBtn} />
            </TooltipTrigger>
            <TooltipContent side="bottom">{t('Toggle notes')}</TooltipContent>
          </Tooltip>

          <div className="hidden min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap px-2 text-[13px] min-[851px]:block">
            <bdi>{folderPath(folderList, current.folderId)}</bdi>
            {current.folderId ? ' / ' : ''}
            <bdi className="font-medium text-foreground">{headerTitle || t('Untitled')}</bdi>
          </div>

          <span
            role="status"
            className="ms-1.5 me-auto inline-flex min-w-0 items-center gap-[5px] overflow-hidden text-ellipsis whitespace-nowrap text-xs text-muted-foreground"
          >
            {headerStatus === 'saved' && (
              <>
                <Check className="size-3.5 shrink-0 stroke-[1.75] text-primary" aria-hidden="true" />{' '}
                <span className="truncate">{t(local ? 'On disk' : 'Saved locally')}</span>
              </>
            )}
            {headerStatus === 'saving' && <span className="truncate">{t('Saving…')}</span>}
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
                aria-label={reading ? t('Edit note') : t('Reading view')}
                onClick={() => read(!reading)}
                className={topIconBtn}
              >
                {reading ? <Pencil aria-hidden="true" /> : <BookOpen aria-hidden="true" />}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">{t('Toggle reading view (Ctrl/⌘ E)')}</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label={w('Focus mode')}
                aria-pressed={focusMode}
                onClick={(e) => {
                  const next = !focusMode
                  if (headerHideTimerRef.current !== null) {
                    window.clearTimeout(headerHideTimerRef.current)
                    headerHideTimerRef.current = null
                  }
                  setFocusMode(next)
                  setHeaderRevealed(false)
                  if (next) {
                    e.currentTarget.blur()
                    if (reading) read(false)
                  }
                }}
                className={`${topIconBtn} ${
                  focusMode ? 'bg-accent-soft text-primary hover:bg-accent-soft hover:text-primary' : ''
                }`}
              >
                <Focus aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">{w('Toggle focus mode')}</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label={w('Quick switch')}
                onClick={() => setCommandOpen(true)}
                className={topIconBtn}
              >
                <CommandIcon aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">{w('Quick switch (Ctrl/⌘ K)')}</TooltipContent>
          </Tooltip>

          {update && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                void change(async () => {
                  await update()
                  return undefined
                })
              }
              className={topBtn}
            >
              {t('Update app')}
            </Button>
          )}

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                disabled={!note.id}
                aria-label={t('Export Markdown')}
                onClick={handleExport}
                className={topIconBtn}
              >
                <Download aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">{t('Export Markdown')}</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                disabled={!note.id || store.kind === 'file'}
                aria-label={t('Delete note')}
                onClick={() => requestDeleteNote(current)}
                className={`${topIconBtn} hover:text-destructive`}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">{t('Delete note')}</TooltipContent>
          </Tooltip>
        </header>

        {showBannerError && (
          <div
            role="alert"
            className="shrink-0 border-0 border-b border-solid border-destructive/40 bg-destructive/10 px-4 py-2 text-[13px] leading-[1.4] text-foreground"
          >
            {(headerStatus !== 'conflict' && t(error)) ||
              (headerStatus === 'conflict'
                ? t(
                    local
                      ? 'File changed on disk. Export your draft and reload from disk.'
                      : 'Changed in another tab. Export your draft before reloading.',
                  )
                : t('Save failed. Export your draft to keep a copy.'))}
            {local && (
              <Button variant="outline" size="sm" onClick={() => reload(true)}>
                {t('Reload from disk')}
              </Button>
            )}
          </div>
        )}

        {!note.id ? (
          <div className="m-auto p-5">
            <Button onClick={() => change(() => add())}>{t('New note')}</Button>
          </div>
        ) : (
          <DocumentSurface
            rename={() => {
              const name = prompt(t('Rename'), note.title)
              if (name && name !== note.title) void change(() => store.rename!(note, name))
            }}
            key={note.id + ':' + epoch}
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
        onNewNote={() => void change(() => add())}
        onToggleReading={() => read(!reading)}
        onToggleFocus={() => {
          const next = !focusMode
          setFocusMode(next)
          setHeaderRevealed(false)
          if (next && reading) read(false)
        }}
        onToggleSidebar={() => toggle(!open)}
        onExport={handleExport}
        onOpenSettings={handleOpenSettings}
      />

      <AlertDialogPrimitive.Root
        open={pendingDelete !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setPendingDelete(null)
        }}
      >
        <AlertDialogPrimitive.Portal>
          <AlertDialogPrimitive.Overlay
            data-slot="alert-dialog-overlay"
            className="fixed inset-0 z-50 bg-black/40"
          />
          <AlertDialogPrimitive.Content
            data-slot="alert-dialog-content"
            dir={dir}
            className="fixed top-1/2 left-1/2 z-50 grid w-[min(420px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-[12px] border border-solid border-border bg-popover p-5 font-sans text-popover-foreground shadow-[0_20px_54px_-14px_rgb(0_0_0_/_0.3)] outline-none"
          >
            <div className="grid gap-1.5 text-start">
              <AlertDialogPrimitive.Title className="text-[15px] font-semibold tracking-[-0.01em] text-foreground">
                {w('Delete note?')}
              </AlertDialogPrimitive.Title>
              <AlertDialogPrimitive.Description className="text-[13px] leading-[1.55] text-muted-foreground">
                {local ? (
                  t('Move this file to .raasta-trash?')
                ) : pendingDelete && pendingDelete.id !== note.id ? (
                  <>
                    {w('This note will be permanently deleted from this device:')}{' '}
                    <bdi className="font-medium text-foreground">{deleteTargetTitle}</bdi>
                  </>
                ) : (
                  w('This note will be permanently deleted from this device.')
                )}
              </AlertDialogPrimitive.Description>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <AlertDialogPrimitive.Cancel asChild>
                <Button variant="outline" size="sm">
                  {w('Cancel')}
                </Button>
              </AlertDialogPrimitive.Cancel>
              <AlertDialogPrimitive.Action asChild>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    const target = pendingDelete
                    setPendingDelete(null)
                    if (target) void confirmDeleteNote(target)
                  }}
                >
                  {w('Delete')}
                </Button>
              </AlertDialogPrimitive.Action>
            </div>
          </AlertDialogPrimitive.Content>
        </AlertDialogPrimitive.Portal>
      </AlertDialogPrimitive.Root>
    </SidebarProvider>
  )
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
  workspaceId: string
  menu: React.ReactNode
  controls: {
    folders: Folder[]
    tags: string[]
    store: Store
    run: (action: () => Promise<void>) => Promise<void>
  }
  notes: Note[]
  scope: Scope
  filter: (s: Scope) => void
  activeId: string
  error: string
  fileInputRef: RefObject<HTMLInputElement | null>
  onNewNote: (folderId?: string) => void
  onOpenNote: (note: Note) => void
  onDeleteNote: (note: Note) => void
  onImport: (files: File[]) => void
}) {
  const t = useT()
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
  }

  return (
    <>
      <SidebarHeader className="gap-2">
        <div className="flex min-h-[44px] items-center gap-[7px] px-[5px] font-[650] text-sidebar-foreground">
          <img width="23" src={import.meta.env.BASE_URL + "mark.svg"} alt="" className="w-[23px] shrink-0" />
          <span className="truncate">{t('Raasta Notes')}</span>
        </div>

        <Button
          variant="outline"
          size="sm"
          disabled={controls.store.kind === 'file'}
          onClick={() => onNewNote()}
          className="h-[34px] w-full shrink-0 justify-center gap-[7px] rounded-md border border-solid border-border bg-background px-2.5 py-[7px] text-[13px] font-[550] text-foreground shadow-none hover:bg-accent hover:text-foreground [&_svg]:size-4 [&_svg]:stroke-[1.7]"
        >
          <Plus aria-hidden="true" />
          {t('New note')}
        </Button>

        <label className="flex shrink-0 items-center gap-[7px] rounded-md border border-solid border-border bg-background px-2.5 py-[7px] text-muted-foreground focus-within:border-primary">
          <Search className="size-4 shrink-0 stroke-[1.7]" aria-hidden="true" />
          <Input
            type="search"
            placeholder={t('Search notes')}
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
            const files = Array.from(e.target.files ?? [])
            e.target.value = ''
            if (files.length) onImport(files)
          }}
        />
        <Button
          variant="ghost"
          size="sm"
          disabled={controls.store.kind === 'file'}
          onClick={() => fileInputRef.current?.click()}
          className="h-auto w-full shrink-0 justify-start gap-[7px] rounded-[5px] border-0 bg-transparent px-[7px] py-[5px] text-start text-[13px] font-normal text-muted-foreground hover:bg-accent hover:text-foreground max-[721px]:min-h-[34px] [&_svg]:size-4 [&_svg]:stroke-[1.7]"
        >
          <FileUp aria-hidden="true" />
          {t('Import Markdown')}
        </Button>
        {menu}
      </SidebarFooter>
    </>
  )
}

function DocumentSurface({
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
  note: Note
  current: Note
  controls: {
    folders: Folder[]
    tags: string[]
    store: Store
    run: (action: () => Promise<void>) => Promise<void>
  }
  reading: boolean
  focusMode: boolean
  switching: boolean
  rename: () => void
  draftRef: RefObject<UseDraftResult | null>
  onDraftMeta: (meta: DraftMeta) => void
}) {
  const t = useT()
  const lang = useContext(LanguageContext)
  const { dark, dir } = useContext(Preferences)
  const draft = useDraft(note, controls.store.save)

  // Keep synchronous ref updated for header actions, switching, and deletion.
  draftRef.current = draft

  useEffect(() => {
    onDraftMeta({ noteId: note.id, title: draft.title, status: draft.status })
  }, [note.id, draft.title, draft.status, onDraftMeta])

  return (
    <ScrollArea
      className="min-h-0 min-w-0 flex-1 bg-background"
      viewportClassName="overscroll-y-contain [&>div]:!flex [&>div]:min-h-full [&>div]:!w-full [&>div]:!min-w-0 [&>div]:flex-col"
    >
      <div className={`${styles.document} flex min-h-full min-w-0 flex-1 flex-col bg-background`}>
      {reading ? (
        <h1 className={styles.title} dir="auto">
          {draft.title || t('Untitled')}
        </h1>
      ) : (
        <Input
          className={`${styles.title} h-auto rounded-none border-0 bg-transparent p-0 shadow-none focus-visible:ring-0`}
          dir="auto"
          readOnly={controls.store.kind !== 'browser'}
          disabled={switching}
          aria-label={t('Note title')}
          placeholder={t('Untitled')}
          value={draft.title}
          onChange={(e) => draft.setTitle(e.target.value)}
        />
      )}
      {!reading && (
        <div className={styles.metadata}>
          {controls.store.kind === 'directory' && (
            <Button size="sm" variant="ghost" onClick={rename}>
              <Pencil />
              {t('Rename')}
            </Button>
          )}
          <Metadata {...controls} note={current} />
        </div>
      )}
      <RaastaEditor
        style={{ display: reading ? 'none' : undefined }}
        className={styles.editor}
        theme={dark ? 'dark' : 'light'}
        locale={lang}
        uiDir={dir}
        contentLanguage={lang === 'fa' ? 'fa-IR' : 'en'}
        format="md"
        preset={focusMode ? 'obsidian' : 'cms'}
        mode="wysiwyg"
        chrome={
          focusMode
            ? { toolbar: 'none', statusBar: false, modeSwitcher: false, blockHandles: true }
            : { toolbar: 'compact', statusBar: false, modeSwitcher: true, blockHandles: false }
        }
        layout={{ height: '100%', minHeight: '0' }}
        defaultValue={note.content}
        onChange={draft.setContent}
        placeholder={t('Start writing…')}
      />
      {reading && <Reading content={draft.getContent()} />}
      </div>
    </ScrollArea>
  )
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
  open: boolean
  onOpenChange: (open: boolean) => void
  dir: 'ltr' | 'rtl'
  notes: Note[]
  folders: Folder[]
  activeId: string
  reading: boolean
  focusMode: boolean
  onSelectNote: (note: Note) => void
  onNewNote: () => void
  onToggleReading: () => void
  onToggleFocus: () => void
  onToggleSidebar: () => void
  onExport: () => void
  onOpenSettings: () => void
}) {
  const t = useT()
  const w = useWorkspaceT()

  function runAndClose(fn: () => void) {
    onOpenChange(false)
    fn()
  }

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      dir={dir}
      title={w('Quick switch')}
      description={w('Search notes and commands')}
    >
      <CommandInput placeholder={w('Jump to note or command…')} />
      <CommandList>
        <CommandEmpty>{w('No notes found.')}</CommandEmpty>
        <CommandGroup heading={t('Notes')}>
          {notes.map((n) => {
            const title = n.title.trim() || t('Untitled')
            const folder = folderPath(folders, n.folderId)
            const isCurrent = n.id === activeId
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
                    {w('Current')}
                  </span>
                )}
              </CommandItem>
            )
          })}
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading={w('Actions')}>
          <CommandItem onSelect={() => runAndClose(onNewNote)}>
            <Plus aria-hidden="true" />
            <span>{w('Create a new note')}</span>
          </CommandItem>
          <CommandItem onSelect={() => runAndClose(onToggleReading)}>
            {reading ? <Pencil aria-hidden="true" /> : <BookOpen aria-hidden="true" />}
            <span>{reading ? t('Edit note') : w('Toggle reading view')}</span>
            <CommandShortcut dir="ltr">{shortcutModifier}E</CommandShortcut>
          </CommandItem>
          <CommandItem onSelect={() => runAndClose(onToggleFocus)}>
            <Focus aria-hidden="true" />
            <span>{focusMode ? w('Exit focus mode') : w('Toggle focus mode')}</span>
          </CommandItem>
          <CommandItem onSelect={() => runAndClose(onToggleSidebar)}>
            <PanelLeft aria-hidden="true" />
            <span>{t('Toggle notes')}</span>
          </CommandItem>
          <CommandItem onSelect={() => runAndClose(onExport)}>
            <Download aria-hidden="true" />
            <span>{t('Export Markdown')}</span>
          </CommandItem>
          <CommandItem onSelect={() => runAndClose(onOpenSettings)}>
            <SettingsIcon aria-hidden="true" />
            <span>{w('Open settings')}</span>
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}
