import { useEffect, useRef } from "react";
import { getSocket } from "./socket";

// Seat changes of one event, pushed by the server the moment someone holds, buys or releases a seat.
export function useEventSeats(eventId, onSeats) {
  const fn = useRef(onSeats);
  fn.current = onSeats;
  useEffect(() => {
    if (!eventId) return;
    const s = getSocket();
    const handler = (p) => {
      if (p.eventId === eventId) fn.current(p);
    };
    s.on("seats", handler);
    s.emit("watch", eventId);
    // after a reconnect the server has forgotten our room
    const rejoin = () => s.emit("watch", eventId);
    s.on("connect", rejoin);
    return () => {
      s.off("seats", handler);
      s.off("connect", rejoin);
      s.emit("unwatch", eventId);
    };
  }, [eventId]);
}

export function useSocketEvent(name, handler) {
  const fn = useRef(handler);
  fn.current = handler;
  useEffect(() => {
    const s = getSocket();
    const h = (p) => fn.current(p);
    s.on(name, h);
    return () => s.off(name, h);
  }, [name]);
}
