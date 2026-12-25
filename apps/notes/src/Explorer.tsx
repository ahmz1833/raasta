import { type ReactNode, useEffect, useRef, useState, type DragEvent } from 'react'
import { toast } from 'sonner'
import {
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  FilePlus2,
  FileText,
  Folder,
  FolderInput,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Smile,
  Trash2,
  X,
} from 'lucide-react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  canDropExplorerItem,
  EXPLORER_DRAG_MIME,
  getValidFolderTargets,
  hasInternalDragType,
  readDragItem,
  ROOT_DROP_ID,
  serializeDragItem,
  type DragItem,
} from './explorer-dnd'
import { useExplorerT } from './explorer-labels'
import { FolderIcon, FolderIconPickerDialog } from './FolderIcon'
import {
  readPinnedNotes,
  replacePinnedNoteId,
  togglePinnedNote,
  writePinnedNotes,
} from './pinned-notes'
import {
  ancestors,
  flattenFolderTree,
  matches,
  type Folder as Group,
  type Scope,
} from './organization'
import type { Props } from './Organize'
import type { Note } from './db'
import { useT } from './i18n'
import s from './Sidebar.module.css'

interface TreeProps extends Props {
  workspaceId: string
  notes: Note[]
  active: string
  scope: Scope
  filter: (s: Scope) => void
  openNote: (note: Note) => void
  newNote: (id: string) => void
  onDeleteNote?: (note: Note) => void
}

interface FolderEditState extends Group {
  originalName: string
  key: number
}

const HOVER_EXPAND_MS = 450

const toolBtn =
  'h-7 w-7 shrink-0 rounded-[5px] border-0 bg-transparent p-0 text-muted-foreground hover:bg-accent hover:text-foreground max-[721px]:min-h-[34px] max-[721px]:w-[34px] [&_svg]:size-4 [&_svg]:stroke-[1.7]'

const actionBtn =
  'h-6 w-6 shrink-0 rounded-[5px] border-0 bg-transparent p-0 text-muted-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground max-[721px]:h-[34px] max-[721px]:w-[34px] [&_svg]:size-3.5 [&_svg]:stroke-[1.7]'

// Compute move destinations only when Radix mounts the open menu.
function MenuItems({ render }: { render: () => ReactNode }) {
  return <>{render()}</>
}

export function Explorer({
  workspaceId,
  folders,
  tags,
  notes,
  active,
  scope,
  filter,
  store,
  run,
  openNote,
  newNote,
  onDeleteNote,
}: TreeProps) {
  const t = useT()
  const et = useExplorerT()

  const [editing, edit] = useState<FolderEditState>()
  const [deletingFolder, setDeletingFolder] = useState<Group | null>(null)
  const [iconFolder, setIconFolder] = useState<Group | null>(null)
  const [pinnedIds, setPinnedIds] = useState<string[]>(() => readPinnedNotes(workspaceId))
  const [tagsOpen, setTagsOpen] = useState(false)
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null)
  const [dragging, setDragging] = useState<DragItem | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)

  useEffect(() => {
    setPinnedIds(readPinnedNotes(workspaceId))
  }, [workspaceId])

  function updatePinned(next: string[]) {
    setPinnedIds(next)
    writePinnedNotes(workspaceId, next)
  }

  function handleTogglePin(noteId: string) {
    updatePinned(togglePinnedNote(pinnedIds, noteId))
  }

  const draggingRef = useRef<DragItem | null>(null)
  const hoverTimerRef = useRef<number | null>(null)
  const hoverFolderRef = useRef<string | null>(null)
  const suppressFocusRestoreRef = useRef(false)
  const folderInputRef = useRef<HTMLInputElement>(null)
  const editKeyRef = useRef(0)
  const commitGuardRef = useRef(false)
  const hadFocusRef = useRef(false)

  const closed = new Set(scope.closed)
  const searching = !!(scope.query.trim() || scope.tag)
  const visible = notes.filter((n) => matches(n, { ...scope, folder: undefined }))
  const paths = new Set(visible.flatMap((n) => ancestors(folders, n.folderId).map((f) => f.id)))
  const title = (n: Note) => n.title.trim() || t('Untitled')

  function clearHoverExpand() {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current)
      hoverTimerRef.current = null
    }
    hoverFolderRef.current = null
  }

  function clearDragState() {
    clearHoverExpand()
    draggingRef.current = null
    setDragging(null)
    setDropTarget(null)
  }

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current !== null) {
        window.clearTimeout(hoverTimerRef.current)
      }
    }
  }, [])

  const editingKey = editing?.key
  const editingId = editing?.id
  useEffect(() => {
    if (editingKey === undefined) return
    const frame = window.requestAnimationFrame(() => {
      const input = folderInputRef.current
      if (!input) return
      input.focus()
      if (editingId) input.select()
    })
    return () => window.cancelAnimationFrame(frame)
  }, [editingKey, editingId])

  function handleMenuCloseAutoFocus(e: Event) {
    if (suppressFocusRestoreRef.current) {
      e.preventDefault()
      suppressFocusRestoreRef.current = false
    }
  }

  function openFolderEditor(group: Group, fromMenu = false) {
    if (fromMenu) suppressFocusRestoreRef.current = true
    commitGuardRef.current = false
    hadFocusRef.current = false
    if (!group.id && group.parentId) {
      expandFolderIfClosed(group.parentId)
    }
    editKeyRef.current += 1
    edit({ ...group, originalName: group.id ? group.name : '', key: editKeyRef.current })
  }

  function cancelFolderEdit() {
    commitGuardRef.current = true
    edit(undefined)
  }

  function commitInlineFolder(current: FolderEditState) {
    if (commitGuardRef.current) return
    const trimmed = current.name.trim()
    if (!trimmed || (current.id && trimmed === current.originalName.trim())) {
      cancelFolderEdit()
      return
    }
    commitGuardRef.current = true
    run(async () => {
      try {
        const folder = await store.saveFolder(trimmed, current.id || undefined, current.parentId)
        if (current.id) {
          edit((prev) => (prev?.key === current.key ? undefined : prev))
        } else {
          const nextClosed = scope.closed
            ? scope.closed.filter((id) => id !== current.parentId)
            : undefined
          filter({ ...scope, query: '', folder, closed: nextClosed })
          edit((prev) => (prev?.key === current.key ? undefined : prev))
        }
      } catch (err) {
        if (editKeyRef.current === current.key) {
          commitGuardRef.current = false
        }
        throw err
      }
    })
  }

  function requestDeleteFolder(folder: Group) {
    suppressFocusRestoreRef.current = true
    setDeletingFolder(folder)
  }

  function openIconPicker(folder: Group) {
    suppressFocusRestoreRef.current = true
    setIconFolder(folder)
  }

  function expandFolderIfClosed(folderId: string) {
    if (!folderId || !closed.has(folderId)) return
    const next = new Set(scope.closed)
    next.delete(folderId)
    filter({ ...scope, closed: [...next] })
  }

  function scheduleHoverExpand(folderId: string, expanded: boolean) {
    if (expanded || searching) {
      clearHoverExpand()
      return
    }
    if (hoverFolderRef.current === folderId) return
    clearHoverExpand()
    hoverFolderRef.current = folderId
    hoverTimerRef.current = window.setTimeout(() => {
      hoverTimerRef.current = null
      hoverFolderRef.current = null
      const next = new Set(scope.closed)
      next.delete(folderId)
      filter({ ...scope, closed: [...next] })
    }, HOVER_EXPAND_MS)
  }

  function moveNote(note: Note, targetFolderId: string) {
    if (!canDropExplorerItem({ kind: 'note', id: note.id }, targetFolderId, folders, notes)) return
    const destinationName = targetFolderId
      ? (folders.find((f) => f.id === targetFolderId)?.name ?? '')
      : ''
    run(async () => {
      const nextId = await store.move(note.id, targetFolderId)
      if (typeof nextId === 'string' && nextId !== note.id) {
        updatePinned(replacePinnedNoteId(pinnedIds, note.id, nextId))
      }
      if (targetFolderId) expandFolderIfClosed(targetFolderId)
      toast.success(
        targetFolderId ? `${et('Moved note to')} ${destinationName}` : et('Moved note to root'),
      )
    })
  }

  function moveFolder(folder: Group, targetFolderId: string) {
    if (!canDropExplorerItem({ kind: 'folder', id: folder.id }, targetFolderId, folders, notes)) {
      return
    }
    const destinationName = targetFolderId
      ? (folders.find((f) => f.id === targetFolderId)?.name ?? '')
      : ''
    run(async () => {
      await store.saveFolder(folder.name, folder.id, targetFolderId)
      if (targetFolderId) expandFolderIfClosed(targetFolderId)
      toast.success(
        targetFolderId ? `${et('Moved folder to')} ${destinationName}` : et('Moved folder to root'),
      )
    })
  }

  function applyDrop(item: DragItem, targetFolderId: string) {
    if (item.kind === 'note') {
      const note = notes.find((n) => n.id === item.id)
      if (note) moveNote(note, targetFolderId)
    } else {
      const folder = folders.find((f) => f.id === item.id)
      if (folder) moveFolder(folder, targetFolderId)
    }
  }

  function handleDragStart(item: DragItem, e: DragEvent) {
    e.stopPropagation()
    draggingRef.current = item
    setDragging(item)
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData(EXPLORER_DRAG_MIME, serializeDragItem(item))
  }

  function handleDragEnd() {
    clearDragState()
  }

  function isInternalEvent(e: DragEvent) {
    return draggingRef.current !== null && hasInternalDragType(e.dataTransfer)
  }

  function handleFolderDragOver(folderId: string, expanded: boolean, e: DragEvent) {
    if (!isInternalEvent(e)) return
    const item = draggingRef.current
    if (item && !canDropExplorerItem(item, folderId, folders, notes)) {
      e.stopPropagation()
      e.dataTransfer.dropEffect = 'none'
      clearHoverExpand()
      if (dropTarget === folderId) setDropTarget(null)
      return
    }
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = 'move'
    if (dropTarget !== folderId) setDropTarget(folderId)
    scheduleHoverExpand(folderId, expanded)
  }

  function handleFolderDragLeave(folderId: string, e: DragEvent) {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
    if (hoverFolderRef.current === folderId) clearHoverExpand()
    if (dropTarget === folderId) setDropTarget(null)
  }

  function handleFolderDrop(folderId: string, e: DragEvent) {
    if (!isInternalEvent(e)) return
    const item = readDragItem(e.dataTransfer, draggingRef.current)
    e.preventDefault()
    e.stopPropagation()
    clearDragState()
    if (item) applyDrop(item, folderId)
  }

  function handleRootDragOver(e: DragEvent) {
    if ((e.target as Element).closest('[data-folder-group]')) return
    if (!isInternalEvent(e)) return
    const item = draggingRef.current
    if (item && !canDropExplorerItem(item, '', folders, notes)) {
      e.dataTransfer.dropEffect = 'none'
      if (dropTarget === ROOT_DROP_ID) setDropTarget(null)
      return
    }
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    clearHoverExpand()
    if (dropTarget !== ROOT_DROP_ID) setDropTarget(ROOT_DROP_ID)
  }

  function handleRootDragLeave(e: DragEvent) {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
    if (dropTarget === ROOT_DROP_ID) setDropTarget(null)
  }

  function handleRootDrop(e: DragEvent) {
    if ((e.target as Element).closest('[data-folder-group]')) return
    if (!isInternalEvent(e)) return
    const item = readDragItem(e.dataTransfer, draggingRef.current)
    e.preventDefault()
    clearDragState()
    if (item) applyDrop(item, '')
  }

  function renderFolderMoveSubmenu(f: Group, kind: 'context' | 'dropdown') {
    const targets = getValidFolderTargets({ kind: 'folder', id: f.id }, folders, notes)
    const allowed = new Set(targets.folders.map((t) => t.id))
    const tree = flattenFolderTree(folders).filter(({ folder }) => allowed.has(folder.id))
    const Sub = kind === 'context' ? ContextMenuSub : DropdownMenuSub
    const SubTrigger = kind === 'context' ? ContextMenuSubTrigger : DropdownMenuSubTrigger
    const SubContent = kind === 'context' ? ContextMenuSubContent : DropdownMenuSubContent
    const Item = kind === 'context' ? ContextMenuItem : DropdownMenuItem
    const empty = !targets.includeRoot && tree.length === 0

    return (
      <Sub>
        <SubTrigger>
          <FolderInput />
          <span>{et('Move to…')}</span>
        </SubTrigger>
        <SubContent>
          {targets.includeRoot && (
            <Item onSelect={() => moveFolder(f, '')}>
              <Folder />
              <span>{t('Root')}</span>
            </Item>
          )}
          {tree.map(({ folder: target, depth }) => (
            <Item
              key={target.id}
              style={{ paddingInlineStart: `${8 + depth * 14}px` }}
              onSelect={() => moveFolder(f, target.id)}
            >
              {depth > 0 && (
                <span aria-hidden="true" className="-ms-1.5 h-3.5 w-px shrink-0 bg-border" />
              )}
              <FolderIcon icon={target.icon} />
              <span dir="auto" className="truncate">
                {target.name}
              </span>
            </Item>
          ))}
          {empty && (
            <Item disabled>
              <span>{et('No other folders')}</span>
            </Item>
          )}
        </SubContent>
      </Sub>
    )
  }

  function renderFolderMenuItems(f: Group, kind: 'context' | 'dropdown') {
    const Item = kind === 'context' ? ContextMenuItem : DropdownMenuItem
    const Separator = kind === 'context' ? ContextMenuSeparator : DropdownMenuSeparator

    return (
      <>
        <Item onSelect={() => newNote(f.id)}>
          <FilePlus2 />
          <span>{t('New note')}</span>
        </Item>
        <Item onSelect={() => openFolderEditor({ id: '', name: '', parentId: f.id }, true)}>
          <FolderPlus />
          <span>{t('New subfolder')}</span>
        </Item>
        {store.kind !== 'directory' && (
          <Item onSelect={() => openFolderEditor(f, true)}>
            <Pencil />
            <span>{t('Rename')}</span>
          </Item>
        )}
        {store.setFolderIcon && (
          <Item onSelect={() => openIconPicker(f)}>
            <Smile />
            <span>{et('Change icon')}</span>
          </Item>
        )}
        {store.kind !== 'directory' && renderFolderMoveSubmenu(f, kind)}
        <Separator />
        <Item variant="destructive" onSelect={() => requestDeleteFolder(f)}>
          <Trash2 />
          <span>{t('Delete folder')}</span>
        </Item>
      </>
    )
  }

  function renderNoteMoveSubmenu(n: Note, kind: 'context' | 'dropdown') {
    const targets = getValidFolderTargets({ kind: 'note', id: n.id }, folders, notes)
    const allowed = new Set(targets.folders.map((t) => t.id))
    const tree = flattenFolderTree(folders).filter(({ folder }) => allowed.has(folder.id))
    const Sub = kind === 'context' ? ContextMenuSub : DropdownMenuSub
    const SubTrigger = kind === 'context' ? ContextMenuSubTrigger : DropdownMenuSubTrigger
    const SubContent = kind === 'context' ? ContextMenuSubContent : DropdownMenuSubContent
    const Item = kind === 'context' ? ContextMenuItem : DropdownMenuItem
    const empty = !targets.includeRoot && tree.length === 0

    return (
      <Sub>
        <SubTrigger>
          <FolderInput />
          <span>{et('Move to…')}</span>
        </SubTrigger>
        <SubContent>
          {targets.includeRoot && (
            <Item onSelect={() => moveNote(n, '')}>
              <Folder />
              <span>{t('Unfiled')}</span>
            </Item>
          )}
          {tree.map(({ folder: target, depth }) => (
            <Item
              key={target.id}
              style={{ paddingInlineStart: `${8 + depth * 14}px` }}
              onSelect={() => moveNote(n, target.id)}
            >
              {depth > 0 && (
                <span aria-hidden="true" className="-ms-1.5 h-3.5 w-px shrink-0 bg-border" />
              )}
              <FolderIcon icon={target.icon} />
              <span dir="auto" className="truncate">
                {target.name}
              </span>
            </Item>
          ))}
          {empty && (
            <Item disabled>
              <span>{et('No other folders')}</span>
            </Item>
          )}
        </SubContent>
      </Sub>
    )
  }

  function renderNoteMenuItems(n: Note, kind: 'context' | 'dropdown') {
    const Item = kind === 'context' ? ContextMenuItem : DropdownMenuItem
    const Separator = kind === 'context' ? ContextMenuSeparator : DropdownMenuSeparator
    const isPinned = pinnedIds.includes(n.id)

    return (
      <>
        <Item onSelect={() => openNote(n)}>
          <FileText />
          <span>{et('Open')}</span>
        </Item>
        <Item onSelect={() => handleTogglePin(n.id)}>
          {isPinned ? <PinOff /> : <Pin />}
          <span>{isPinned ? et('Unpin note') : et('Pin note')}</span>
        </Item>
        {store.kind !== 'file' && renderNoteMoveSubmenu(n, kind)}
        {store.kind !== 'file' && onDeleteNote && (
          <>
            <Separator />
            <Item variant="destructive" onSelect={() => onDeleteNote(n)}>
              <Trash2 />
              <span>{t('Delete note')}</span>
            </Item>
          </>
        )}
      </>
    )
  }

  function renderInlineFolderInput(current: FolderEditState) {
    return (
      <Input
        key={current.key}
        ref={folderInputRef}
        autoFocus
        dir="auto"
        aria-label={t('Folder name')}
        placeholder={t('Folder name')}
        value={current.name}
        onFocus={() => {
          hadFocusRef.current = true
        }}
        onChange={(e) => edit({ ...current, name: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            e.stopPropagation()
            commitInlineFolder(current)
          } else if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            cancelFolderEdit()
          }
        }}
        onBlur={() => {
          if (!hadFocusRef.current) return
          commitInlineFolder(current)
        }}
        draggable={false}
        onDragStart={(e) => {
          e.preventDefault()
          e.stopPropagation()
        }}
        className="h-[26px] min-w-0 flex-1 rounded-[4px] border border-solid border-ring bg-background px-1.5 py-0 text-[13px] font-normal text-foreground shadow-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/60 md:text-[13px]"
      />
    )
  }

  function renderFolderDraftRow() {
    if (!editing || editing.id !== '') return null
    return (
      <div
        data-folder-draft=""
        draggable={false}
        onDragStart={(e) => {
          e.preventDefault()
          e.stopPropagation()
        }}
        className="flex min-w-0 items-center gap-[7px] rounded-[5px] py-[2px] ps-[26px] pe-[5px] text-muted-foreground"
      >
        <Folder className="size-4 shrink-0 stroke-[1.7]" />
        {renderInlineFolderInput(editing)}
      </div>
    )
  }

  function branch(parent = '') {
    return (
      <>
        {editing && editing.id === '' && (editing.parentId ?? '') === parent && renderFolderDraftRow()}
        {folders
          .filter((f) => (f.parentId ?? '') === parent && (!searching || paths.has(f.id)))
          .map((f) => {
            const expanded = searching || !closed.has(f.id)
            const selected = scope.folder === f.id
            const menuKey = `folder:${f.id}`
            const isDraggingThis = dragging?.kind === 'folder' && dragging.id === f.id
            const isDropActive = dropTarget === f.id
            const isRenamingThis = editing?.id === f.id

            return (
              <Collapsible
                key={f.id}
                open={expanded}
                data-folder-group={f.id}
                data-drop-active={isDropActive ? 'true' : undefined}
                onDragOver={(e) => handleFolderDragOver(f.id, expanded, e)}
                onDragLeave={(e) => handleFolderDragLeave(f.id, e)}
                onDrop={(e) => handleFolderDrop(f.id, e)}
                className={`${s.folderGroup} ${isDropActive ? s.folderDropActive : ''}`}
              >
                <ContextMenu>
                  <ContextMenuTrigger asChild>
                    <div
                      data-folder-id={f.id}
                      data-selected={selected}
                      data-menu-open={openMenuKey === menuKey ? 'true' : undefined}
                      draggable={store.kind !== 'directory' && !isRenamingThis}
                      onDragStart={(e) => handleDragStart({ kind: 'folder', id: f.id }, e)}
                      onDragEnd={handleDragEnd}
                      className={`${s.row} relative flex items-center rounded-[5px] pe-0.5 transition-[background-color,color] duration-150 ease-out motion-reduce:transition-none hover:bg-accent hover:text-foreground ${
                        selected ? 'bg-accent text-foreground' : 'text-muted-foreground'
                      } ${isDraggingThis ? s.dragging : ''}`}
                    >
                      {isRenamingThis && editing ? (
                        <div className="flex min-w-0 flex-1 items-center gap-[7px] px-[7px] py-[2px]">
                          <ChevronRight
                            style={expanded ? { transform: 'rotate(90deg)' } : undefined}
                            className={`${s.chevron} shrink-0 stroke-[1.7]`}
                          />
                          <FolderIcon icon={f.icon} expanded={expanded} className="size-4" />
                          {renderInlineFolderInput(editing)}
                        </div>
                      ) : (
                        <>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-expanded={expanded}
                                onClick={() => {
                                  const next = new Set(scope.closed)
                                  if (expanded) next.add(f.id)
                                  else next.delete(f.id)
                                  filter({
                                    ...scope,
                                    query: '',
                                    tag: undefined,
                                    folder: f.id,
                                    closed: [...next],
                                  })
                                }}
                                className="h-auto min-w-0 flex-1 justify-start gap-[7px] rounded-[5px] border-0 bg-transparent px-[7px] py-[5px] text-start text-[13px] font-normal text-inherit hover:bg-transparent hover:text-inherit max-[721px]:min-h-[34px] [&_svg]:stroke-[1.7]"
                              >
                                <ChevronRight className={`${s.chevron} shrink-0`} />
                                <FolderIcon icon={f.icon} expanded={expanded} className="size-4" />
                                <span dir="auto" className="overflow-hidden text-ellipsis whitespace-nowrap">
                                  {f.name}
                                </span>
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent side="top">
                              <bdi>{f.name}</bdi>
                            </TooltipContent>
                          </Tooltip>
                          <div className={`${s.actions} shrink-0 items-center`}>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  aria-label={`${t('New note in')} ${f.name}`}
                                  draggable={false}
                                  onDragStart={(e) => {
                                    e.preventDefault()
                                    e.stopPropagation()
                                  }}
                                  onClick={() => {
                                    expandFolderIfClosed(f.id)
                                    newNote(f.id)
                                  }}
                                  className={actionBtn}
                                >
                                  <Plus />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent side="top">
                                {t('New note in')} <bdi>{f.name}</bdi>
                              </TooltipContent>
                            </Tooltip>
                            <DropdownMenu
                              onOpenChange={(open) =>
                                setOpenMenuKey((prev) =>
                                  open ? menuKey : prev === menuKey ? null : prev,
                                )
                              }
                            >
                              <DropdownMenuTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  aria-label={`${et('More actions for')} ${f.name}`}
                                  draggable={false}
                                  onDragStart={(e) => {
                                    e.preventDefault()
                                    e.stopPropagation()
                                  }}
                                  className={actionBtn}
                                >
                                  <MoreHorizontal />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent
                                align="end"
                                onCloseAutoFocus={handleMenuCloseAutoFocus}
                              >
                                <MenuItems render={() => renderFolderMenuItems(f, 'dropdown')} />
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </>
                      )}
                    </div>
                  </ContextMenuTrigger>
                  <ContextMenuContent onCloseAutoFocus={handleMenuCloseAutoFocus}>
                    <MenuItems render={() => renderFolderMenuItems(f, 'context')} />
                  </ContextMenuContent>
                </ContextMenu>
                <CollapsibleContent className="ms-3 min-w-0 border-0 border-s border-solid border-border ps-[5px]">
                  {branch(f.id)}
                </CollapsibleContent>
              </Collapsible>
            )
          })}
        {visible
          .filter((n) => (n.folderId ?? '') === parent)
          .sort((a, b) => title(a).localeCompare(title(b)))
          .map((n) => {
            const isCurrent = active === n.id
            const noteTitle = title(n)
            const menuKey = `note:${n.id}`
            const isDraggingThis = dragging?.kind === 'note' && dragging.id === n.id

            return (
              <ContextMenu key={n.id}>
                <ContextMenuTrigger asChild>
                  <div
                    data-note-id={n.id}
                    data-menu-open={openMenuKey === menuKey ? 'true' : undefined}
                    draggable
                    onDragStart={(e) => handleDragStart({ kind: 'note', id: n.id }, e)}
                    onDragEnd={handleDragEnd}
                    className={`${s.row} relative flex items-center rounded-[5px] pe-0.5 transition-[background-color,color] duration-150 ease-out motion-reduce:transition-none ${
                      isCurrent
                        ? 'bg-accent-soft text-primary'
                        : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                    } ${isDraggingThis ? s.dragging : ''}`}
                  >
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-current={isCurrent}
                      onClick={() => openNote(n)}
                      className={`h-auto min-w-0 flex-1 justify-start gap-[7px] rounded-[5px] border-0 bg-transparent ps-[26px] pe-[5px] py-[5px] text-start text-[13px] text-inherit hover:bg-transparent hover:text-inherit max-[721px]:min-h-[34px] [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:stroke-[1.7] ${
                        isCurrent ? 'font-[550]' : 'font-normal'
                      }`}
                    >
                      <FileText />
                      <span dir="auto" className="overflow-hidden text-ellipsis whitespace-nowrap">
                        {noteTitle}
                      </span>
                    </Button>
                    <div className={`${s.actions} shrink-0 items-center`}>
                      <DropdownMenu
                        onOpenChange={(open) =>
                          setOpenMenuKey((prev) => (open ? menuKey : prev === menuKey ? null : prev))
                        }
                      >
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`${et('More actions for')} ${noteTitle}`}
                            draggable={false}
                            onDragStart={(e) => {
                              e.preventDefault()
                              e.stopPropagation()
                            }}
                            className={actionBtn}
                          >
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          align="end"

                          onCloseAutoFocus={handleMenuCloseAutoFocus}
                        >
                          <MenuItems render={() => renderNoteMenuItems(n, 'dropdown')} />
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>
                </ContextMenuTrigger>
                <ContextMenuContent onCloseAutoFocus={handleMenuCloseAutoFocus}>
                  <MenuItems render={() => renderNoteMenuItems(n, 'context')} />
                </ContextMenuContent>
              </ContextMenu>
            )
          })}
      </>
    )
  }

  const rootDropActive = dropTarget === ROOT_DROP_ID
  const showRootHint = dragging !== null && canDropExplorerItem(dragging, '', folders, notes)
  const pinnedNotes = pinnedIds
    .map((id) => notes.find((n) => n.id === id))
    .filter((n): n is Note => n !== undefined)

  return (
    <>
      {tags.length > 0 && (
        <Collapsible
          open={tagsOpen}
          onOpenChange={setTagsOpen}
          className="mb-1 shrink-0 border-0 border-b border-solid border-border/70 pb-1.5"
        >
          <button
            type="button"
            aria-expanded={tagsOpen}
            onClick={() => setTagsOpen((prev) => !prev)}
            className="flex w-full items-center gap-1.5 rounded-[5px] border-0 bg-transparent px-[7px] py-[5px] text-start text-[11px] font-[650] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground ltr:uppercase ltr:tracking-[0.06em] max-[721px]:min-h-[34px]"
          >
            <ChevronRight
              aria-hidden="true"
              style={tagsOpen ? { transform: 'rotate(90deg)' } : undefined}
              className={`${s.chevron} shrink-0 stroke-[1.7]`}
            />
            <span>{t('Tags')}</span>
            {scope.tag && !tagsOpen ? (
              <span
                dir="auto"
                className="ms-1 truncate rounded bg-accent-soft px-1.5 py-0.5 text-[10px] font-medium normal-case tracking-normal text-primary"
              >
                #{scope.tag}
              </span>
            ) : null}
            <span className="ms-auto rounded bg-accent px-1.5 py-0.5 text-[10px] font-medium normal-case tracking-normal text-muted-foreground tabular-nums">
              {tags.length}
            </span>
          </button>
          <CollapsibleContent>
            <div className="flex max-h-[140px] flex-wrap items-center gap-1 overflow-y-auto px-[5px] pt-1.5 pb-0.5">
              {tags.map((tag) => {
                const pressed = scope.tag === tag
                return (
                  <Button
                    key={tag}
                    variant={pressed ? 'secondary' : 'ghost'}
                    size="sm"
                    aria-pressed={pressed}
                    onClick={() => filter({ ...scope, tag: pressed ? undefined : tag })}
                    className={`h-auto max-w-full justify-start whitespace-normal wrap-anywhere rounded-[5px] border-0 px-[7px] py-[5px] text-start text-xs shadow-none max-[721px]:min-h-[34px] ${
                      pressed
                        ? 'bg-accent-soft font-[550] text-primary hover:bg-accent-soft hover:text-primary'
                        : 'bg-accent font-normal text-muted-foreground hover:bg-accent hover:text-foreground'
                    }`}
                  >
                    #{tag}
                  </Button>
                )
              })}
            </div>
          </CollapsibleContent>
        </Collapsible>
      )}
      {pinnedNotes.length > 0 && (
        <div
          data-pinned-notes=""
          aria-label={et('Pinned')}
          className="mb-1.5 grid shrink-0 grid-cols-2 gap-1.5 border-0 border-b border-solid border-border/70 pb-2"
        >
          {pinnedNotes.map((n) => {
            const isCurrent = active === n.id
            const noteTitle = title(n)
            return (
              <ContextMenu key={n.id}>
                <ContextMenuTrigger asChild>
                  <div
                    data-pinned-note-id={n.id}
                    className={`group relative flex h-9 min-w-0 items-center rounded-lg border border-solid transition-[background-color,border-color,color] duration-150 ease-out motion-reduce:transition-none ${
                      isCurrent
                        ? 'border-primary/40 bg-accent-soft text-primary'
                        : 'border-border/80 bg-background/70 text-foreground hover:border-border hover:bg-accent'
                    }`}
                  >
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          aria-current={isCurrent ? 'page' : undefined}
                          onClick={() => openNote(n)}
                          className="flex h-full min-w-0 flex-1 items-center gap-1.5 rounded-lg border-0 bg-transparent px-2 text-start text-[12px] font-medium text-inherit outline-none"
                        >
                          <FileText aria-hidden="true" className="size-3.5 shrink-0 opacity-80 stroke-[1.7]" />
                          <span dir="auto" className="min-w-0 flex-1 truncate">
                            {noteTitle}
                          </span>
                        </button>
                      </TooltipTrigger>
                      <TooltipContent side="bottom">
                        <bdi>{noteTitle}</bdi>
                      </TooltipContent>
                    </Tooltip>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          aria-label={`${et('Unpin')} ${noteTitle}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            handleTogglePin(n.id)
                          }}
                          className="me-1 hidden h-5 w-5 shrink-0 place-items-center rounded border-0 bg-transparent p-0 text-muted-foreground hover:bg-background/70 hover:text-foreground focus-visible:grid group-hover:grid max-[721px]:grid"
                        >
                          <X aria-hidden="true" className="size-3 stroke-[1.8]" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent side="top">{et('Unpin')}</TooltipContent>
                    </Tooltip>
                  </div>
                </ContextMenuTrigger>
                <ContextMenuContent onCloseAutoFocus={handleMenuCloseAutoFocus}>
                  <MenuItems render={() => renderNoteMenuItems(n, 'context')} />
                </ContextMenuContent>
              </ContextMenu>
            )
          })}
        </div>
      )}
      <div className="flex shrink-0 items-center gap-0.5">
        <Button
          variant="ghost"
          size="sm"
          onDragOver={handleRootDragOver}
          onDragLeave={handleRootDragLeave}
          onDrop={handleRootDrop}
          onClick={() => filter({ query: '' })}
          className="me-auto h-auto rounded-[5px] border-0 bg-transparent px-[7px] py-[5px] text-start text-[11px] font-[650] text-muted-foreground hover:bg-accent hover:text-foreground ltr:uppercase ltr:tracking-[0.06em] max-[721px]:min-h-[34px]"
        >
          {showRootHint ? et('Drop to move to root') : t('Files')}
        </Button>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              disabled={store.kind === 'file'}
              aria-label={t('New folder')}
              onClick={() => openFolderEditor({ id: '', name: '', parentId: '' })}
              className={toolBtn}
            >
              <FolderPlus />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top">{t('New folder')}</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t(closed.size ? 'Expand all' : 'Collapse all')}
              onClick={() => filter({ query: '', closed: closed.size ? [] : folders.map((f) => f.id) })}
              className={toolBtn}
            >
              {closed.size ? <ChevronsUpDown /> : <ChevronsDownUp />}
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top">{t(closed.size ? 'Expand all' : 'Collapse all')}</TooltipContent>
        </Tooltip>
      </div>
      <ScrollArea
        className="min-h-[100px] flex-1"
        viewportClassName="[&>div]:!flex [&>div]:min-h-full [&>div]:!w-full [&>div]:!min-w-0 [&>div]:flex-col"
      >
        <ContextMenu>
          <ContextMenuTrigger asChild>
            <nav
              data-tree-root=""
              data-drop-active={rootDropActive ? 'true' : undefined}
              aria-label={t('Files')}
              onDragOver={handleRootDragOver}
              onDragLeave={handleRootDragLeave}
              onDrop={handleRootDrop}
              className={`flex min-h-full min-w-0 flex-1 flex-col rounded-[6px] pb-4 transition-[background-color,box-shadow] duration-150 ease-out motion-reduce:transition-none ${
                rootDropActive ? s.rootDropActive : ''
              }`}
            >
              {branch()}
              {!visible.length && searching && (
                <p className="m-0 px-[7px] py-2 text-[13px] text-muted-foreground">
                  {t('No matching notes')}
                </p>
              )}
              <div data-tree-empty="" className="flex min-h-[48px] flex-1 items-end px-2 pb-1">
                {showRootHint && (
                  <span
                    className={`text-[11px] transition-opacity duration-150 motion-reduce:transition-none ${
                      rootDropActive
                        ? 'font-medium text-primary opacity-100'
                        : 'text-muted-foreground opacity-70'
                    }`}
                  >
                    {et('Drop to move to root')}
                  </span>
                )}
              </div>
            </nav>
          </ContextMenuTrigger>
          <ContextMenuContent onCloseAutoFocus={handleMenuCloseAutoFocus}>
            <ContextMenuItem disabled={store.kind === 'file'} onSelect={() => newNote('')}>
              <FilePlus2 />
              <span>{t('New note')}</span>
            </ContextMenuItem>
            <ContextMenuItem
              disabled={store.kind === 'file'}
              onSelect={() => openFolderEditor({ id: '', name: '', parentId: '' }, true)}
            >
              <FolderPlus />
              <span>{t('New folder')}</span>
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>
      </ScrollArea>
      <FolderIconPickerDialog
        folder={iconFolder}
        onOpenChange={(open) => {
          if (!open) setIconFolder(null)
        }}
        onSelect={(icon) => {
          const target = iconFolder
          setIconFolder(null)
          if (!target || !store.setFolderIcon) return
          run(async () => {
            await store.setFolderIcon!(target.id, icon)
          })
        }}
      />
      <AlertDialog
        open={deletingFolder !== null}
        onOpenChange={(open) => {
          if (!open) setDeletingFolder(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('Delete folder')}
              {deletingFolder ? (
                <>
                  {' '}
                  <bdi>{deletingFolder.name}</bdi>
                </>
              ) : null}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {store.kind === 'directory'
                ? t('Only empty local folders can be deleted.')
                : t('Delete this folder? Its notes and subfolders will move up one level.')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{et('Cancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const target = deletingFolder
                setDeletingFolder(null)
                if (!target) return
                run(async () => {
                  await store.removeFolder(target.id)
                  if (scope.folder === target.id) {
                    filter({ ...scope, folder: target.parentId ?? '' })
                  }
                  if (editing?.id === target.id) edit(undefined)
                })
              }}
            >
              {et('Delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
