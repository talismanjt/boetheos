import { Database, FileText, FolderTree, GitBranch, LayoutDashboard, Server, SquareTerminal } from 'lucide-react'

export const moduleCards = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, description: 'See workspace health, running services, and recent output at a glance.' },
  { id: 'applications', label: 'Services', icon: Server, description: 'Discover, configure, and run development servers and workers.' },
  { id: 'logs', label: 'Logs', icon: SquareTerminal, description: 'Follow live service output and diagnose startup issues.' },
  { id: 'databases', label: 'Databases', icon: Database, description: 'Browse local tables, inspect records and follow relationships.' },
  { id: 'architecture', label: 'Architecture', icon: FolderTree, description: 'Explore the folder structure and see how configured services fit together.' },
  { id: 'documents', label: 'Documents', icon: FileText, description: 'Read and edit Markdown in the selected workspace.' },
  { id: 'git', label: 'Git Workflow', icon: GitBranch, description: 'Work with branches, inspect changes, and review commit history.' },
] as const

export type ModuleId = typeof moduleCards[number]['id']
