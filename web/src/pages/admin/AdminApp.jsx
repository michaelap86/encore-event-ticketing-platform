import { Suspense, lazy } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { BarChart3, Building2, CalendarDays, Hourglass, LayoutDashboard, Mail, Receipt, ScanLine, ScrollText, Search, Settings, TicketPercent, Users } from "lucide-react";
import { Shell, DemoStrip, Navbar } from "../../components/Layout";
import { Spinner } from "../../components/ui";

const Dashboard = lazy(() => import("./Dashboard"));
const Events = lazy(() => import("./Events"));
const EventEdit = lazy(() => import("./EventEdit"));
const Orders = lazy(() => import("./Orders"));
const Promos = lazy(() => import("./Promos"));
const Venues = lazy(() => import("./Venues"));
const Operations = lazy(() => import("./Operations"));
const People = lazy(() => import("./People"));
const Reports = lazy(() => import("./Reports"));
const System = lazy(() => import("./System"));

const NAV = [
  { to: "/admin", label: "Overview", icon: LayoutDashboard, end: true },
  { heading: "Sales" },
  { to: "/admin/events", label: "Events", icon: CalendarDays },
  { to: "/admin/orders", label: "Orders", icon: Receipt },
  { to: "/admin/promos", label: "Promo codes", icon: TicketPercent },
  { heading: "Venues" },
  { to: "/admin/venues", label: "Venues & layouts", icon: Building2 },
  { heading: "Operations" },
  { to: "/admin/checkin", label: "Check-in", icon: ScanLine },
  { to: "/admin/holds", label: "Live holds", icon: Hourglass },
  { to: "/admin/tickets", label: "Ticket lookup", icon: Search },
  { heading: "People" },
  { to: "/admin/people", label: "Customers & staff", icon: Users },
  { heading: "Insights" },
  { to: "/admin/reports", label: "Reports", icon: BarChart3 },
  { heading: "System" },
  { to: "/admin/settings", label: "Settings", icon: Settings },
  { to: "/admin/emails", label: "E-mail outbox", icon: Mail },
  { to: "/admin/logs", label: "Activity log", icon: ScrollText },
];

export default function AdminApp() {
  return (
    <div className="min-h-screen">
      <DemoStrip />
      <Navbar />
      <Shell title="Admin" nav={NAV}>
        <Suspense fallback={<div className="grid min-h-[40vh] place-items-center"><Spinner className="h-7 w-7 text-brand" /></div>}>
          <Routes>
            <Route index element={<Dashboard />} />
            <Route path="events" element={<Events />} />
            <Route path="events/:id" element={<EventEdit />} />
            <Route path="orders" element={<Orders />} />
            <Route path="promos" element={<Promos />} />
            <Route path="venues" element={<Venues />} />
            <Route path="checkin" element={<Operations tab="checkin" />} />
            <Route path="holds" element={<Operations tab="holds" />} />
            <Route path="tickets" element={<Operations tab="tickets" />} />
            <Route path="people" element={<People />} />
            <Route path="reports" element={<Reports />} />
            <Route path="settings" element={<System tab="settings" />} />
            <Route path="emails" element={<System tab="emails" />} />
            <Route path="logs" element={<System tab="logs" />} />
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Routes>
        </Suspense>
      </Shell>
    </div>
  );
}
