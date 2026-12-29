import {
  Award,
  BookOpen,
  Brain,
  CalendarDays,
  HeartPulse,
  LayoutDashboard,
  ListTodo,
  MessageCircle,
  Plug,
  RefreshCw,
  Settings,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  Zap,
} from "lucide-react";

export const PRIMARY_NAV = [
  { to: "/tasks", label: "Schedule", icon: ListTodo },
  { to: "/goals", label: "Goals", icon: Target },
  { to: "/progress", label: "Progress", icon: TrendingUp },
  { to: "/playbook", label: "Playbook", icon: BookOpen },
  { to: "/connections", label: "Connections", icon: Plug },
] as const;

export const MORE_NAV = [
  { to: "/calendar", label: "Calendar", icon: CalendarDays },
  { to: "/planner", label: "Planner", icon: Sparkles },
  { to: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { to: "/checkin", label: "Check-in", icon: HeartPulse },
  { to: "/recovery", label: "Recovery", icon: RefreshCw },
  { to: "/intentions", label: "If-then plans", icon: Zap },
  { to: "/breakdown", label: "Task breakdown", icon: Brain },
  { to: "/achievements", label: "Milestones", icon: Award },
  { to: "/feedback", label: "Feedback", icon: MessageCircle },
  { to: "/trash", label: "Trash", icon: Trash2 },
  { to: "/settings", label: "Settings", icon: Settings },
] as const;

export const ALL_NAV = [...PRIMARY_NAV, ...MORE_NAV];
