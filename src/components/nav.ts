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

// The app is organised around Chat, Plan, Connections and Settings. Everything else is reached from Plan.
export const PRIMARY_NAV = [
  { to: "/plan", label: "Plan", icon: ListTodo },
  { to: "/connections", label: "Connections", icon: Plug },
  { to: "/settings", label: "Settings", icon: Settings },
] as const;

export const PLAN_NAV = [
  { to: "/tasks", label: "Schedule", icon: ListTodo, detail: "Today's blocks: start, pause, finish and move missed work." },
  { to: "/calendar", label: "Calendar", icon: CalendarDays, detail: "Your week, with connected calendar events shown as fixed." },
  { to: "/goals", label: "Goals", icon: Target, detail: "Outcomes your tasks are linked to." },
  { to: "/progress", label: "Progress", icon: TrendingUp, detail: "What was planned and what got done." },
] as const;

export const MORE_NAV = [
  { to: "/playbook", label: "Playbook", icon: BookOpen },
  { to: "/planner", label: "Planner", icon: Sparkles },
  { to: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { to: "/checkin", label: "Check-in", icon: HeartPulse },
  { to: "/recovery", label: "Recovery", icon: RefreshCw },
  { to: "/intentions", label: "If-then plans", icon: Zap },
  { to: "/breakdown", label: "Task breakdown", icon: Brain },
  { to: "/achievements", label: "Milestones", icon: Award },
  { to: "/feedback", label: "Feedback", icon: MessageCircle },
  { to: "/trash", label: "Trash", icon: Trash2 },
] as const;

export const ALL_NAV = [...PRIMARY_NAV, ...PLAN_NAV, ...MORE_NAV];
