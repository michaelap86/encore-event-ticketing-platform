import { useCallback, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Ticket } from "lucide-react";
import { useSocketEvent } from "../lib/live";

// A small "someone just bought tickets" pill that makes the live demo feel alive.
export default function SalesPulse() {
  const [item, setItem] = useState(null);
  const onSale = useCallback((p) => {
    const id = Math.random();
    setItem({ id, text: `${p.count} ${p.count === 1 ? "ticket" : "tickets"} just sold for ${p.title}` });
    setTimeout(() => setItem((cur) => (cur?.id === id ? null : cur)), 4200);
  }, []);
  useSocketEvent("sale", onSale);
  return (
    <div className="pointer-events-none fixed bottom-4 left-4 z-40 hidden sm:block">
      <AnimatePresence>
        {item && (
          <motion.div key={item.id} initial={{ opacity: 0, y: 16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10 }} className="glass flex max-w-xs items-center gap-2.5 rounded-full py-2 pl-2.5 pr-4 text-xs font-semibold shadow-lift">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ok/15 text-ok"><Ticket className="h-3.5 w-3.5" /></span>
            <span className="line-clamp-2">{item.text}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
