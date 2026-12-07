import type { SVGProps } from "react";
import {
  ArrowUpRight, Award, Bell, Building2, CalendarDays,
  ChartNoAxesColumn, CircleUserRound, FileText, Folder,
  LayoutDashboard, ListChecks, LogOut, Menu, MessageSquare, Search,
  Settings, Users, X,
} from "lucide-react";

const icons = {
  overview: LayoutDashboard,
  internships: Search,
  applications: FileText,
  profile: CircleUserRound,
  tasks: ListChecks,
  attendance: CalendarDays,
  documents: Folder,
  certificates: Award,
  notifications: Bell,
  settings: Settings,
  analytics: ChartNoAxesColumn,
  chat: MessageSquare,
  logout: LogOut,
  menu: Menu,
  close: X,
  building: Building2,
  users: Users,
  arrow: ArrowUpRight,
} as const;

export type IconName = keyof typeof icons;

export function Icon({ name, ...props }: SVGProps<SVGSVGElement> & { name: IconName }) {
  const LucideIcon = icons[name];
  return <LucideIcon aria-hidden="true" strokeWidth={1.7} {...props} />;
}
