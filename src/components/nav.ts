import {
  Award,
  BookOpen,
  Brain,
  CalendarDays,
  HeartPulse,
  LayoutDashboard,
  ListTodo,
  MessageCircle,
  RefreshCw,
  Settings,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  Zap,
} from "lucide-react";

export const PRIMARY_NAV = [
  { to: "/tasks", label: "Today", icon: ListTodo },
  { to: "/planner", label: "Planner", icon: Sparkles },
  { to: "/calendar", label: "Calendar", icon: CalendarDays },
  { to: "/goals", label: "Goals", icon: Target },
  { to: "/progress", label: "Progress", icon: TrendingUp },
  { to: "/playbook", label: "Playbook", icon: BookOpen },
] as const;

export const MORE_NAV = [
  { to: "/dashboard", label: "Command Center", icon: LayoutDashboard },
  { to: "/checkin", label: "Check-in", icon: HeartPulse },
  { to: "/recovery", label: "Recovery", icon: RefreshCw },
  { to: "/intentions", label: "If-then plans", icon: Zap },
  { to: "/breakdown", label: "Task breakdown", icon: Brain },
  { to: "/achievements", label: "Milestones", icon: Award },
  { to: "/feedback", label: "Beta feedback", icon: MessageCircle },
  { to: "/trash", label: "Trash", icon: Trash2 },
  { to: "/settings", label: "Settings", icon: Settings },
] as const;

export const ALL_NAV = [...PRIMARY_NAV, ...MORE_NAV];
