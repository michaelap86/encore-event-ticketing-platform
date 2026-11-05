import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { api } from "./api";
import { useSession } from "./session";
import { useToast } from "./toast";

const Ctx = createContext(null);
export const useSaved = () => useContext(Ctx);

// Saved events (hearts) and sold-out waiting lists for the signed-in person.
export function SavedProvider({ children }) {
  const { user } = useSession();
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation();
  const [fav, setFav] = useState(() => new Set());
  const [wait, setWait] = useState(() => new Set());

  useEffect(() => {
    if (!user) {
      setFav(new Set());
      setWait(new Set());
      return;
    }
    api.get("/api/me/saved").then((r) => {
      setFav(new Set(r.favoriteIds));
      setWait(new Set(r.waitlistIds));
    }).catch(() => {});
  }, [user?.id]);

  const needLogin = useCallback(() => {
    toast("Sign in to save events", "info");
    nav(`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`);
  }, [nav, loc, toast]);

  const toggleFav = useCallback(async (id) => {
    if (!user) return needLogin();
    const on = !fav.has(id);
    setFav((s) => { const n = new Set(s); on ? n.add(id) : n.delete(id); return n; });
    try {
      await (on ? api.put(`/api/me/favorites/${id}`) : api.del(`/api/me/favorites/${id}`));
      toast(on ? "Saved to your list" : "Removed from your list", "ok");
    } catch (e) {
      setFav((s) => { const n = new Set(s); on ? n.delete(id) : n.add(id); return n; });
      toast(e.message, "error");
    }
  }, [user, fav, needLogin, toast]);

  const toggleWait = useCallback(async (id) => {
    if (!user) return needLogin();
    const on = !wait.has(id);
    try {
      await (on ? api.put(`/api/me/waitlist/${id}`) : api.del(`/api/me/waitlist/${id}`));
      setWait((s) => { const n = new Set(s); on ? n.add(id) : n.delete(id); return n; });
      toast(on ? "You are on the waiting list" : "Removed from the waiting list", "ok", on ? "We will e-mail you if seats come back." : undefined);
    } catch (e) {
      toast(e.message, "error");
    }
  }, [user, wait, needLogin, toast]);

  const value = useMemo(() => ({ fav, wait, toggleFav, toggleWait }), [fav, wait, toggleFav, toggleWait]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
