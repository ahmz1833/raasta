import * as React from 'react'
import { PanelLeft } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const SIDEBAR_WIDTH = 'min(272px, 88vw)'

type SidebarContextProps = {
  open: boolean
  setOpen: (open: boolean) => void
  toggleSidebar: () => void
  isMobile: boolean
  side: 'left' | 'right'
}

const SidebarContext = React.createContext<SidebarContextProps | null>(null)

function useSidebar() {
  const context = React.useContext(SidebarContext)
  if (!context) {
    throw new Error('useSidebar must be used within a SidebarProvider.')
  }
  return context
}

function SidebarProvider({
  open: openProp,
  onOpenChange,
  isMobile = false,
  side = 'left',
  className,
  style,
  children,
  ...props
}: React.ComponentProps<'div'> & {
  open: boolean
  onOpenChange: (open: boolean) => void
  isMobile?: boolean
  side?: 'left' | 'right'
}) {
  const setOpen = React.useCallback(
    (value: boolean) => {
      onOpenChange(value)
    },
    [onOpenChange],
  )

  const toggleSidebar = React.useCallback(() => {
    setOpen(!openProp)
  }, [openProp, setOpen])

  const value = React.useMemo<SidebarContextProps>(
    () => ({ open: openProp, setOpen, toggleSidebar, isMobile, side }),
    [openProp, setOpen, toggleSidebar, isMobile, side],
  )

  return (
    <SidebarContext.Provider value={value}>
      <div
        data-slot="sidebar-wrapper"
        data-sidebar-state={openProp ? 'expanded' : 'collapsed'}
        style={
          {
            '--sidebar-width': SIDEBAR_WIDTH,
            ...style,
          } as React.CSSProperties
        }
        className={cn('flex h-dvh w-full min-w-0 overflow-hidden', className)}
        {...props}
      >
        {children}
      </div>
    </SidebarContext.Provider>
  )
}

function Sidebar({
  className,
  innerClassName,
  children,
  ...props
}: React.ComponentProps<'aside'> & {
  innerClassName?: string
}) {
  const { open, side } = useSidebar()
  const state = open ? 'expanded' : 'collapsed'

  return (
    <aside
      data-slot="sidebar"
      data-state={state}
      data-side={side}
      aria-hidden={!open || undefined}
      inert={!open || undefined}
      className={cn(
        'relative h-full shrink-0 overflow-hidden border-0 border-e border-solid border-sidebar-border bg-sidebar text-[13px] text-sidebar-foreground',
        'transition-[width,border-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
        open ? 'w-[var(--sidebar-width)]' : 'w-0 border-transparent',
        className,
      )}
      {...props}
    >
      <div
        data-slot="sidebar-inner"
        className={cn(
          'absolute inset-y-0 end-0 flex h-full w-[var(--sidebar-width)] flex-col gap-2 overflow-auto px-2.5 pb-3',
          'transition-opacity duration-150 ease-out motion-reduce:transition-none',
          open ? 'opacity-100' : 'pointer-events-none opacity-0',
          innerClassName,
        )}
      >
        {children}
      </div>
    </aside>
  )
}

function SidebarHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sidebar-header"
      className={cn('flex shrink-0 flex-col gap-2', className)}
      {...props}
    />
  )
}

function SidebarContent({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sidebar-content"
      className={cn('flex min-h-0 flex-1 flex-col gap-2 overflow-x-hidden overflow-y-auto', className)}
      {...props}
    />
  )
}

function SidebarFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sidebar-footer"
      className={cn('flex shrink-0 flex-col gap-1', className)}
      {...props}
    />
  )
}

function SidebarTrigger({ className, onClick, ref, ...props }: React.ComponentProps<typeof Button>) {
  const { toggleSidebar, open } = useSidebar()

  return (
    <Button
      ref={ref}
      type="button"
      data-slot="sidebar-trigger"
      variant="ghost"
      size="icon"
      aria-expanded={open}
      onClick={(event) => {
        onClick?.(event)
        if (!event.defaultPrevented) toggleSidebar()
      }}
      className={cn(className)}
      {...props}
    >
      <PanelLeft aria-hidden="true" />
    </Button>
  )
}

export {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
}
