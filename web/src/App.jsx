import { Suspense, lazy } from "react";
import { Route, Routes, Navigate } from "react-router-dom";
import { PublicLayout, RequireRole } from "./components/Layout";
import { Spinner } from "./components/ui";
import SalesPulse from "./components/SalesPulse";
import { useSession } from "./lib/session";
import Home from "./pages/Home";
import Events from "./pages/Events";
import EventDetail from "./pages/EventDetail";
import Checkout from "./pages/Checkout";
import Order from "./pages/Order";
import Account from "./pages/Account";
import Scanner from "./pages/Scanner";
import { Login, Register } from "./pages/Auth";

const AdminApp = lazy(() => import("./pages/admin/AdminApp"));
const Loading = () => <div className="grid min-h-[60vh] place-items-center"><Spinner className="h-8 w-8 text-brand" /></div>;

export default function App() {
  const { ready, config } = useSession();
  if (!ready || !config) return <Loading />;
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route element={<PublicLayout />}>
          <Route index element={<Home />} />
          <Route path="events" element={<Events />} />
          <Route path="events/:slug" element={<EventDetail />} />
          <Route path="login" element={<Login />} />
          <Route path="register" element={<Register />} />
          <Route path="checkout/:id" element={<RequireRole roles={["customer", "staff", "admin"]}><Checkout /></RequireRole>} />
          <Route path="orders/:id" element={<RequireRole roles={["customer", "staff", "admin"]}><Order /></RequireRole>} />
          <Route path="account" element={<RequireRole roles={["customer", "staff", "admin"]}><Account /></RequireRole>} />
          <Route path="scan" element={<RequireRole roles={["staff", "admin"]}><Scanner /></RequireRole>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
        <Route path="admin/*" element={<RequireRole roles={["admin"]}><AdminApp /></RequireRole>} />
      </Routes>
      <SalesPulse />
    </Suspense>
  );
}
