import { useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronUp, FolderOpen, FileText, Database, RefreshCw, Smile, X, Plus } from 'lucide-react'
import {
  home,
  bookmarks,
  remember,
  readHomeWorkspaceIcon,
  setWorkspaceIcon,
  type Bookmark,
} from './storage/registry'
import { useT } from './i18n'
import { useExplorerT } from './explorer-labels'
import { FolderIcon, IconPickerDialog } from './FolderIcon'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

export function WorkspaceMenu({
  current,
  activate,
  refresh,
  action,
}: {
  current: Bookmark
  activate: (item: Bookmark) => Promise<void>
  refresh: () => Promise<void>
  action?: ReactNode
}) {
  const t = useT()
  const et = useExplorerT()
  const entries = useLiveQuery(() => bookmarks.toArray()) ?? []
  const [expanded, toggle] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [homeIcon, setHomeIcon] = useState<string | undefined>(readHomeWorkspaceIcon)
  const [iconTarget, setIconTarget] = useState<Bookmark | null>(null)

  const iconFor = (item: Bookmark) =>
    item.id === home.id
      ? homeIcon
      : (entries.find((entry) => entry.id === item.id)?.icon ?? item.icon)

  const labelFor = (item: Bookmark) => (item.id === home.id ? t('Browser') : item.name)

  const fallbackFor = (item: Bookmark, className = 'size-4 shrink-0 stroke-[1.7]') =>
    item.handle?.kind === 'file' ? (
      <FileText className={className} />
    ) : item.handle ? (
      <FolderOpen className={className} />
    ) : (
      <Database className={className} />
    )

  function openIconPicker(item: Bookmark) {
    toggle(false)
    setIconTarget({ ...item, name: labelFor(item), icon: iconFor(item) })
  }
  async function run(action: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await action()
      toggle(false)
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError'))
        setError(e instanceof Error ? t(e.message) : t('Could not complete the action.'))
    } finally {
      setBusy(false)
    }
  }
  const alternatives = [home, ...entries].filter((item) => item.id !== current.id)
  const row =
    'h-auto w-full min-w-0 justify-start gap-[7px] rounded-[5px] border-0 bg-transparent px-[7px] py-[5px] text-start text-[13px] font-normal text-muted-foreground hover:bg-accent hover:text-foreground max-[721px]:min-h-[34px] [&_svg]:stroke-[1.7]'
  return (
    <Collapsible
      open={expanded}
      onOpenChange={toggle}
      className="flex min-w-0 shrink-0 flex-col-reverse border-t border-border pt-1 text-[13px]"
    >
      <div className="flex items-center gap-1">
        <ContextMenu>
          <ContextMenuTrigger asChild>
            <div className="flex min-w-0 flex-1">
              <Tooltip>
                <TooltipTrigger asChild>
                  <div className="flex min-w-0 flex-1">
                    <CollapsibleTrigger asChild>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="group h-9 min-w-0 flex-1 justify-start gap-2 rounded-md px-2 text-[13px] text-sidebar-foreground hover:bg-accent data-[state=open]:bg-accent has-[>svg]:px-2"
                        aria-label={t('Workspaces')}
                      >
                        <span className="grid size-6 shrink-0 place-items-center rounded-md bg-accent-soft text-primary [&_svg]:size-3.5">
                          <FolderIcon
                            icon={iconFor(current)}
                            fallback={fallbackFor(current, 'size-3.5 shrink-0 stroke-[1.7]')}
                            className="size-3.5"
                          />
                        </span>
                        <span className="flex-1 truncate text-start">{labelFor(current)}</span>
                        <ChevronUp className="size-3.5 text-muted-foreground transition-transform duration-150 group-data-[state=open]:rotate-180 motion-reduce:transition-none" />
                      </Button>
                    </CollapsibleTrigger>
                  </div>
                </TooltipTrigger>
                <TooltipContent side="top">{t('Workspaces')}</TooltipContent>
              </Tooltip>
            </div>
          </ContextMenuTrigger>
          <ContextMenuContent>
            <ContextMenuItem onSelect={() => openIconPicker(current)}>
              <Smile />
              <span>{et('Change icon')}</span>
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>
        {(current.handle || action) && (
          <Separator
            orientation="vertical"
            className="mx-0.5 shrink-0 self-center data-[orientation=vertical]:h-5"
          />
        )}
        {current.handle && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('Refresh from disk')}
                onClick={() => run(refresh)}
                className="h-9 w-9 shrink-0 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:size-4 [&_svg]:stroke-[1.7]"
              >
                <RefreshCw />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top">{t('Refresh from disk')}</TooltipContent>
          </Tooltip>
        )}
        {action}
      </div>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <CollapsibleContent className="min-w-0">
        <fieldset
          disabled={busy}
          className="mb-1.5 max-h-[42dvh] min-w-0 overflow-x-hidden overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-sm"
        >
          {alternatives.map((item) => (
            <ContextMenu key={item.id}>
              <ContextMenuTrigger asChild>
                <div className="flex items-center">
                  <Button
                    variant="ghost"
                    size="sm"
                    className={`${row} flex-1`}
                    onClick={() => run(() => activate(item))}
                  >
                    <FolderIcon
                      icon={iconFor(item)}
                      fallback={fallbackFor(item)}
                      className="size-4"
                    />
                    <span className="truncate">{labelFor(item)}</span>
                  </Button>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`${et('Change icon')} ${labelFor(item)}`}
                        onClick={() => openIconPicker(item)}
                        className="h-7 w-7 shrink-0 rounded-[5px] text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:size-3.5"
                      >
                        <Smile />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="top">{et('Change icon')}</TooltipContent>
                  </Tooltip>
                  {item.handle && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={t('Forget access') + ' ' + item.name}
                          onClick={() => bookmarks.delete(item.id)}
                          className="h-7 w-7 shrink-0 rounded-[5px] text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:size-3.5"
                        >
                          <X />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent side="top">{t('Forget access')}</TooltipContent>
                    </Tooltip>
                  )}
                </div>
              </ContextMenuTrigger>
              <ContextMenuContent>
                <ContextMenuItem onSelect={() => openIconPicker(item)}>
                  <Smile />
                  <span>{et('Change icon')}</span>
                </ContextMenuItem>
              </ContextMenuContent>
            </ContextMenu>
          ))}
          {alternatives.length > 0 && <div className="my-1 border-t border-border" />}
          <Button
            variant="ghost"
            size="sm"
            className={row}
            onClick={() =>
              run(async () => {
                const name = prompt(t('Workspace name'))?.trim()
                if (!name) return
                const item = { id: crypto.randomUUID(), name }
                await bookmarks.add(item)
                await activate(item)
              })
            }
          >
            <Plus />
            {t('New browser workspace')}
          </Button>
          {typeof window.showDirectoryPicker === 'function' ? (
            <>
              <Button
                variant="ghost"
                size="sm"
                className={row}
                onClick={() =>
                  run(async () => {
                    const dir = await window.showDirectoryPicker({ mode: 'readwrite' })
                    await activate(await remember(dir))
                  })
                }
              >
                <FolderOpen />
                {t('Open local folder')}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className={row}
                onClick={() =>
                  run(async () => {
                    const [file] = await window.showOpenFilePicker({
                      types: [
                        { description: 'Markdown', accept: { 'text/markdown': ['.md', '.markdown'] } },
                      ],
                      excludeAcceptAllOption: true,
                    })
                    if (!/\.(md|markdown)$/i.test(file.name)) throw new Error('Invalid file')
                    await activate(await remember(file))
                  })
                }
              >
                <FileText />
                {t('Open Markdown file')}
              </Button>
            </>
          ) : (
            <p className="px-2 text-muted-foreground">
              {t('Direct folder access requires a supported desktop browser and HTTPS or localhost.')}
            </p>
          )}
        </fieldset>
      </CollapsibleContent>
      <IconPickerDialog
        target={iconTarget}
        description={et('Choose an icon or emoji for this workspace.')}
        fallback={iconTarget ? fallbackFor(iconTarget, 'size-4 shrink-0 stroke-[1.7]') : undefined}
        onOpenChange={(open) => {
          if (!open) setIconTarget(null)
        }}
        onSelect={(icon) => {
          const target = iconTarget
          setIconTarget(null)
          if (!target) return
          if (target.id === home.id) setHomeIcon(icon)
          void setWorkspaceIcon(target.id, icon)
        }}
      />
    </Collapsible>
  )
}
