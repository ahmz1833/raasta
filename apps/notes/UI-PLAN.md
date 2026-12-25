# Raasta Notes interaction migration

Preserve the quiet, compact editor and existing local data. Use the current
shadcn/ui components, Radix primitives, Tailwind semantic palette and Lucide icons.
Keep the tree custom because note identity, nested folders and drop rules belong
to the app. Keep English and Persian strings paired, with direction independent
of language. Portals must inherit palette, font and direction.

## Delivery

1. Explorer. Replace the Files toolbar clutter with one discreet creation menu
   and collapse control. Use ScrollArea and Collapsible for the tree. Give
   notes and folders contextual actions through right click and a keyboard
   and touch accessible menu. Support dragging notes and folders between
   branches and to root. Highlight only valid targets, expand a closed target
   on hover, cancel cleanly, reject cycles and preserve existing content.
   Keep a menu alternative for devices without drag.
2. Workspace. Animate the desktop sidebar and use a modal Sheet on mobile.
   Use Tooltip for icon controls, AlertDialog for destructive actions, and
   a searchable Command dialog for quick switching. Preserve autosave before
   switching and keep errors accessible. Use Sonner for occasional feedback,
   never for every keystroke or autosave.
3. Preferences. Group settings into tabs in a Dialog. Use Select for language,
   layout and note folder. Keep editable text inputs and native file/color
   pickers. Theme previews and custom fonts must work in all portaled UI.

## Motion and verification

The focal interaction is the sidebar sliding toward its logical edge while
the writing area recovers space. Keep routine motion under 220 ms, ease out,
and avoid remount animations on note changes. Show state with disclosure
chevrons, menu transitions and drop highlights. Avoid per-row layout animation
on large trees. Respect reduced motion. Verify production builds, keyboard
navigation, drag persistence, cancellation, focus restoration, offline edits,
existing data, mobile and desktop layouts, Persian RTL and dark themes.
