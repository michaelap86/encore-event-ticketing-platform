import { expireHolds } from "./booking.js";

// Seat holds that run out are released every second, so seats come back on the map without anyone refreshing.
export function tick() {
  expireHolds();
}

export function startScheduler(ms = 1000) {
  const timer = setInterval(() => {
    try {
      tick();
    } catch (e) {
      console.error("scheduler error", e);
    }
  }, ms);
  timer.unref?.();
  return timer;
}
