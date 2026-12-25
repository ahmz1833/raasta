import {
  Archive,
  Book,
  Bookmark,
  BookOpen,
  Brain,
  Briefcase,
  Bug,
  Calendar,
  Camera,
  ChartColumn,
  CheckSquare,
  Clock,
  Code,
  Coffee,
  Compass,
  Cpu,
  Database,
  Dumbbell,
  FileText,
  Film,
  Flag,
  Flame,
  FlaskConical,
  Gamepad2,
  Gift,
  GitBranch,
  Globe,
  GraduationCap,
  Headphones,
  Heart,
  Home,
  Image,
  Inbox,
  Layers,
  LayoutGrid,
  Leaf,
  Library,
  Lightbulb,
  ListTodo,
  Lock,
  Mail,
  Map as MapIcon,
  MessageCircle,
  Moon,
  Music,
  Newspaper,
  Notebook,
  Palette,
  PenLine,
  Pin,
  Plane,
  Quote,
  Rocket,
  ScrollText,
  Server,
  Settings,
  Shield,
  ShoppingBag,
  Sparkles,
  Star,
  Sun,
  Tag,
  Terminal,
  Trophy,
  Users,
  Utensils,
  Wallet,
  Wrench,
  type LucideIcon,
} from 'lucide-react'

export interface LucideIconEntry {
  id: string
  label: string
  keywords: string[]
  Icon: LucideIcon
}

export interface EmojiIconEntry {
  value: string
  label: string
  keywords: string[]
}

export type ParsedFolderIcon = { kind: 'lucide'; id: string } | { kind: 'emoji'; value: string }

export const LUCIDE_FOLDER_ICONS: LucideIconEntry[] = [
  // General & Organization
  { id: 'inbox', label: 'Inbox', keywords: ['mail', 'incoming', 'unsorted'], Icon: Inbox },
  { id: 'archive', label: 'Archive', keywords: ['old', 'storage', 'box'], Icon: Archive },
  { id: 'star', label: 'Star', keywords: ['favorite', 'important', 'bookmark'], Icon: Star },
  { id: 'bookmark', label: 'Bookmark', keywords: ['saved', 'reading', 'mark'], Icon: Bookmark },
  { id: 'tag', label: 'Tag', keywords: ['label', 'category', 'topic'], Icon: Tag },
  { id: 'pin', label: 'Pin', keywords: ['pinned', 'important', 'top'], Icon: Pin },
  { id: 'flag', label: 'Flag', keywords: ['priority', 'alert', 'mark'], Icon: Flag },
  { id: 'layers', label: 'Layers', keywords: ['stack', 'design', 'modules'], Icon: Layers },
  { id: 'layout-grid', label: 'Grid', keywords: ['dashboard', 'overview', 'apps'], Icon: LayoutGrid },
  { id: 'list-todo', label: 'Todo', keywords: ['tasks', 'checklist', 'plan'], Icon: ListTodo },
  { id: 'check-square', label: 'Done', keywords: ['tasks', 'complete', 'check'], Icon: CheckSquare },

  // Writing & Knowledge
  { id: 'book', label: 'Book', keywords: ['read', 'library', 'study'], Icon: Book },
  { id: 'book-open', label: 'Reading', keywords: ['book', 'study', 'docs', 'manual'], Icon: BookOpen },
  { id: 'notebook', label: 'Notebook', keywords: ['journal', 'diary', 'notes'], Icon: Notebook },
  { id: 'pen-line', label: 'Writing', keywords: ['draft', 'author', 'edit'], Icon: PenLine },
  { id: 'file-text', label: 'Document', keywords: ['page', 'article', 'text'], Icon: FileText },
  { id: 'library', label: 'Library', keywords: ['books', 'reference', 'archive'], Icon: Library },
  { id: 'lightbulb', label: 'Ideas', keywords: ['brainstorm', 'thought', 'tip'], Icon: Lightbulb },
  { id: 'graduation-cap', label: 'Study', keywords: ['school', 'university', 'learn', 'course'], Icon: GraduationCap },
  { id: 'newspaper', label: 'News', keywords: ['articles', 'blog', 'press'], Icon: Newspaper },
  { id: 'quote', label: 'Quotes', keywords: ['excerpt', 'citation', 'highlight'], Icon: Quote },
  { id: 'scroll-text', label: 'Scroll', keywords: ['history', 'log', 'story'], Icon: ScrollText },
  { id: 'brain', label: 'Knowledge', keywords: ['mind', 'research', 'ai', 'memory'], Icon: Brain },

  // Work & Tech
  { id: 'briefcase', label: 'Work', keywords: ['job', 'office', 'business', 'career'], Icon: Briefcase },
  { id: 'code', label: 'Code', keywords: ['dev', 'programming', 'software'], Icon: Code },
  { id: 'terminal', label: 'Terminal', keywords: ['cli', 'shell', 'command', 'linux'], Icon: Terminal },
  { id: 'database', label: 'Database', keywords: ['sql', 'data', 'storage'], Icon: Database },
  { id: 'cpu', label: 'Hardware', keywords: ['chip', 'computer', 'system'], Icon: Cpu },
  { id: 'server', label: 'Server', keywords: ['backend', 'cloud', 'infra', 'docker'], Icon: Server },
  { id: 'git-branch', label: 'Git', keywords: ['branch', 'repo', 'version'], Icon: GitBranch },
  { id: 'bug', label: 'Bugs', keywords: ['issue', 'debug', 'fix'], Icon: Bug },
  { id: 'globe', label: 'Web', keywords: ['internet', 'world', 'site'], Icon: Globe },
  { id: 'rocket', label: 'Launch', keywords: ['project', 'startup', 'ship', 'fast'], Icon: Rocket },
  { id: 'wrench', label: 'Tools', keywords: ['config', 'fix', 'build', 'utility'], Icon: Wrench },
  { id: 'settings', label: 'Settings', keywords: ['preferences', 'options', 'gear'], Icon: Settings },
  { id: 'flask-conical', label: 'Lab', keywords: ['science', 'experiment', 'research'], Icon: FlaskConical },
  { id: 'chart-column', label: 'Analytics', keywords: ['stats', 'finance', 'report', 'graph'], Icon: ChartColumn },

  // Life & Creative
  { id: 'home', label: 'Home', keywords: ['personal', 'house', 'family'], Icon: Home },
  { id: 'heart', label: 'Personal', keywords: ['love', 'health', 'favorite'], Icon: Heart },
  { id: 'calendar', label: 'Calendar', keywords: ['date', 'schedule', 'events', 'daily'], Icon: Calendar },
  { id: 'clock', label: 'Time', keywords: ['log', 'routine', 'history'], Icon: Clock },
  { id: 'music', label: 'Music', keywords: ['song', 'audio', 'playlist'], Icon: Music },
  { id: 'headphones', label: 'Podcasts', keywords: ['audio', 'listen', 'music'], Icon: Headphones },
  { id: 'camera', label: 'Photos', keywords: ['picture', 'video', 'media'], Icon: Camera },
  { id: 'image', label: 'Images', keywords: ['gallery', 'art', 'assets'], Icon: Image },
  { id: 'palette', label: 'Design', keywords: ['art', 'color', 'creative', 'ui'], Icon: Palette },
  { id: 'film', label: 'Movies', keywords: ['video', 'cinema', 'watch'], Icon: Film },
  { id: 'gamepad-2', label: 'Gaming', keywords: ['game', 'play', 'fun'], Icon: Gamepad2 },
  { id: 'coffee', label: 'Cafe', keywords: ['break', 'morning', 'drink'], Icon: Coffee },
  { id: 'utensils', label: 'Recipes', keywords: ['food', 'cooking', 'meal'], Icon: Utensils },
  { id: 'dumbbell', label: 'Fitness', keywords: ['gym', 'workout', 'health'], Icon: Dumbbell },
  { id: 'plane', label: 'Travel', keywords: ['trip', 'flight', 'vacation'], Icon: Plane },
  { id: 'map', label: 'Map', keywords: ['places', 'guide', 'travel'], Icon: MapIcon },
  { id: 'compass', label: 'Explore', keywords: ['direction', 'goals', 'adventure'], Icon: Compass },
  { id: 'sun', label: 'Day', keywords: ['morning', 'light', 'summer'], Icon: Sun },
  { id: 'moon', label: 'Night', keywords: ['evening', 'sleep', 'dark'], Icon: Moon },
  { id: 'leaf', label: 'Nature', keywords: ['plant', 'calm', 'eco', 'garden'], Icon: Leaf },
  { id: 'flame', label: 'Hot', keywords: ['fire', 'urgent', 'streak', 'focus'], Icon: Flame },
  { id: 'sparkles', label: 'Highlights', keywords: ['magic', 'ai', 'featured', 'new'], Icon: Sparkles },
  { id: 'shield', label: 'Security', keywords: ['safe', 'privacy', 'backup'], Icon: Shield },
  { id: 'lock', label: 'Private', keywords: ['secret', 'password', 'secure'], Icon: Lock },
  { id: 'users', label: 'People', keywords: ['team', 'contacts', 'meeting'], Icon: Users },
  { id: 'message-circle', label: 'Chat', keywords: ['discussion', 'feedback', 'notes'], Icon: MessageCircle },
  { id: 'mail', label: 'Mail', keywords: ['email', 'letters', 'inbox'], Icon: Mail },
  { id: 'wallet', label: 'Finance', keywords: ['money', 'budget', 'expenses'], Icon: Wallet },
  { id: 'shopping-bag', label: 'Shopping', keywords: ['buy', 'list', 'store'], Icon: ShoppingBag },
  { id: 'gift', label: 'Gifts', keywords: ['present', 'wishlist', 'birthday'], Icon: Gift },
  { id: 'trophy', label: 'Goals', keywords: ['win', 'award', 'achievement'], Icon: Trophy },
]

export const LUCIDE_ICON_MAP = new Map<string, LucideIconEntry>(
  LUCIDE_FOLDER_ICONS.map((entry) => [entry.id, entry]),
)

export const EMOJI_FOLDER_ICONS: EmojiIconEntry[] = [
  // Folders & Documents
  { value: '📁', label: 'Folder', keywords: ['directory', 'files'] },
  { value: '📂', label: 'Open folder', keywords: ['directory', 'files'] },
  { value: '📥', label: 'Inbox', keywords: ['incoming', 'tray', 'mail'] },
  { value: '📦', label: 'Archive', keywords: ['box', 'storage', 'package'] },
  { value: '📝', label: 'Memo', keywords: ['note', 'write', 'draft', 'pencil'] },
  { value: '📄', label: 'Page', keywords: ['document', 'file', 'text'] },
  { value: '📚', label: 'Books', keywords: ['library', 'reading', 'study'] },
  { value: '📖', label: 'Open book', keywords: ['read', 'story', 'novel'] },
  { value: '📓', label: 'Notebook', keywords: ['journal', 'diary', 'notes'] },
  { value: '🔖', label: 'Bookmark', keywords: ['saved', 'mark', 'tag'] },
  { value: '📌', label: 'Pushpin', keywords: ['pin', 'important', 'top'] },
  { value: '🏷️', label: 'Label', keywords: ['tag', 'category'] },

  // Work & Tech
  { value: '💼', label: 'Briefcase', keywords: ['work', 'job', 'office', 'business'] },
  { value: '💻', label: 'Laptop', keywords: ['code', 'dev', 'computer', 'tech'] },
  { value: '🛠️', label: 'Tools', keywords: ['build', 'config', 'fix', 'wrench'] },
  { value: '⚙️', label: 'Gear', keywords: ['settings', 'system', 'options'] },
  { value: '🚀', label: 'Rocket', keywords: ['launch', 'project', 'startup', 'ship'] },
  { value: '🧪', label: 'Lab', keywords: ['experiment', 'science', 'test'] },
  { value: '📊', label: 'Chart', keywords: ['analytics', 'stats', 'finance', 'report'] },
  { value: '🐛', label: 'Bug', keywords: ['issue', 'debug', 'code'] },
  { value: '🔐', label: 'Lock', keywords: ['private', 'security', 'password'] },
  { value: '🌐', label: 'Globe', keywords: ['web', 'internet', 'world'] },
  { value: '🗄️', label: 'File cabinet', keywords: ['database', 'archive', 'storage'] },
  { value: '🧩', label: 'Puzzle', keywords: ['plugin', 'module', 'idea'] },

  // Learning & Ideas
  { value: '💡', label: 'Light bulb', keywords: ['idea', 'brainstorm', 'tip'] },
  { value: '🧠', label: 'Brain', keywords: ['knowledge', 'mind', 'research', 'ai'] },
  { value: '🎓', label: 'Graduation', keywords: ['study', 'school', 'course', 'university'] },
  { value: '✍️', label: 'Writing', keywords: ['author', 'draft', 'essay', 'pen'] },
  { value: '🎯', label: 'Target', keywords: ['goal', 'focus', 'objective'] },
  { value: '✅', label: 'Check', keywords: ['done', 'todo', 'tasks'] },
  { value: '🗓️', label: 'Calendar', keywords: ['date', 'daily', 'schedule', 'plan'] },
  { value: '⏰', label: 'Clock', keywords: ['time', 'alarm', 'reminder'] },
  { value: '🔍', label: 'Search', keywords: ['research', 'find', 'investigate'] },
  { value: '💬', label: 'Speech', keywords: ['chat', 'meeting', 'notes', 'quote'] },
  { value: '📰', label: 'Newspaper', keywords: ['news', 'articles', 'blog'] },
  { value: '🔬', label: 'Microscope', keywords: ['science', 'research', 'study'] },

  // Personal & Life
  { value: '🏠', label: 'House', keywords: ['home', 'personal', 'family'] },
  { value: '❤️', label: 'Heart', keywords: ['love', 'favorite', 'personal', 'health'] },
  { value: '⭐', label: 'Star', keywords: ['favorite', 'important', 'top'] },
  { value: '✨', label: 'Sparkles', keywords: ['highlights', 'magic', 'new', 'ai'] },
  { value: '🔥', label: 'Fire', keywords: ['hot', 'urgent', 'streak', 'focus'] },
  { value: '💰', label: 'Money', keywords: ['finance', 'budget', 'savings', 'wallet'] },
  { value: '🛒', label: 'Shopping', keywords: ['buy', 'groceries', 'list'] },
  { value: '🎁', label: 'Gift', keywords: ['present', 'wishlist', 'birthday'] },
  { value: '🏆', label: 'Trophy', keywords: ['win', 'award', 'goals'] },
  { value: '✈️', label: 'Airplane', keywords: ['travel', 'trip', 'flight', 'vacation'] },
  { value: '🗺️', label: 'World map', keywords: ['travel', 'places', 'guide'] },
  { value: '🧭', label: 'Compass', keywords: ['explore', 'direction', 'adventure'] },

  // Creative & Hobbies
  { value: '🎨', label: 'Palette', keywords: ['design', 'art', 'creative', 'color'] },
  { value: '📷', label: 'Camera', keywords: ['photos', 'media', 'picture'] },
  { value: '🎬', label: 'Clapper', keywords: ['movies', 'film', 'video'] },
  { value: '🎵', label: 'Music', keywords: ['song', 'audio', 'playlist'] },
  { value: '🎧', label: 'Headphones', keywords: ['podcast', 'listen', 'audio'] },
  { value: '🎮', label: 'Game', keywords: ['gaming', 'play', 'fun'] },
  { value: '☕', label: 'Coffee', keywords: ['morning', 'cafe', 'break'] },
  { value: '🍳', label: 'Cooking', keywords: ['food', 'recipes', 'kitchen'] },
  { value: '🏋️', label: 'Fitness', keywords: ['gym', 'workout', 'health'] },
  { value: '🌱', label: 'Seedling', keywords: ['growth', 'plant', 'garden', 'idea'] },
  { value: '🌿', label: 'Herb', keywords: ['nature', 'calm', 'green'] },
  { value: '☀️', label: 'Sun', keywords: ['day', 'morning', 'light'] },
  { value: '🌙', label: 'Moon', keywords: ['night', 'evening', 'sleep'] },
  { value: '🌈', label: 'Rainbow', keywords: ['color', 'happy', 'creative'] },
  { value: '⚡', label: 'Lightning', keywords: ['fast', 'energy', 'quick'] },
  { value: '💎', label: 'Gem', keywords: ['valuable', 'rare', 'obsidian', 'treasure'] },
  { value: '🏴', label: 'Flag', keywords: ['mark', 'priority'] },
  { value: '👥', label: 'People', keywords: ['team', 'contacts', 'friends'] },
  { value: '💌', label: 'Letter', keywords: ['mail', 'love', 'message'] },
  { value: '🎸', label: 'Guitar', keywords: ['music', 'instrument', 'hobby'] },
  { value: '🏔️', label: 'Mountain', keywords: ['nature', 'hike', 'travel'] },
  { value: '🌊', label: 'Wave', keywords: ['ocean', 'sea', 'calm'] },
  { value: '🐱', label: 'Cat', keywords: ['pet', 'animal', 'cute'] },
  { value: '🐶', label: 'Dog', keywords: ['pet', 'animal', 'cute'] },
]

export function formatLucideIcon(id: string): string {
  return `lucide:${id}`
}

export function formatEmojiIcon(value: string): string {
  return `emoji:${value}`
}

export function parseFolderIcon(raw?: string): ParsedFolderIcon | null {
  if (!raw) return null
  if (raw.startsWith('lucide:')) {
    const id = raw.slice('lucide:'.length)
    return id && LUCIDE_ICON_MAP.has(id) ? { kind: 'lucide', id } : null
  }
  if (raw.startsWith('emoji:')) {
    const value = raw.slice('emoji:'.length).trim()
    return value ? { kind: 'emoji', value } : null
  }
  return null
}

function matchesQuery(query: string, label: string, keywords: string[], extra?: string) {
  const normalized = query.trim().toLowerCase()
  if (!normalized) return true
  const terms = normalized.split(/\s+/)
  const haystack = [label, extra ?? '', ...keywords].join(' ').toLowerCase()
  return terms.every((term) => haystack.includes(term))
}

export function searchLucideIcons(query: string): LucideIconEntry[] {
  return LUCIDE_FOLDER_ICONS.filter((entry) =>
    matchesQuery(query, entry.label, entry.keywords, entry.id),
  )
}

export function searchEmojiIcons(query: string): EmojiIconEntry[] {
  const trimmed = query.trim()
  return EMOJI_FOLDER_ICONS.filter(
    (entry) =>
      !trimmed ||
      entry.value.includes(trimmed) ||
      matchesQuery(trimmed, entry.label, entry.keywords),
  )
}

const EMOJI_RE = /\p{Extended_Pictographic}/u

export function isLikelyEmoji(raw: string): boolean {
  const trimmed = raw.trim()
  return trimmed.length > 0 && trimmed.length <= 16 && !/\s/.test(trimmed) && EMOJI_RE.test(trimmed)
}
