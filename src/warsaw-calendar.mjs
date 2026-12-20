export function getWarsawWeekBounds(now = Date.now()) {
  const dateFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit"
  });
  const dateParts = Object.fromEntries(dateFormatter.formatToParts(new Date(now))
    .filter(part => part.type !== "literal").map(part => [part.type, Number(part.value)]));
  const currentDate = new Date(Date.UTC(dateParts.year, dateParts.month - 1, dateParts.day));
  const weekday = currentDate.getUTCDay();
  const daysSinceMonday = (weekday + 6) % 7;
  const monday = new Date(currentDate.getTime() - daysSinceMonday * 86400000);
  const nextMonday = new Date(monday.getTime() + 7 * 86400000);
  const localMidnightToUtc = date => {
    const wallClockUtc = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
      timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
    }).formatToParts(new Date(wallClockUtc))
      .filter(part => part.type !== "literal").map(part => [part.type, Number(part.value)]));
    const observedWallClock = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    return wallClockUtc - (observedWallClock - wallClockUtc);
  };
  return { start: localMidnightToUtc(monday), end: localMidnightToUtc(nextMonday) };
}

export function getWarsawMonthBounds(now = Date.now()) {
  const dateFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit"
  });
  const dateParts = Object.fromEntries(dateFormatter.formatToParts(new Date(now))
    .filter(part => part.type !== "literal").map(part => [part.type, Number(part.value)]));
  const monthStart = new Date(Date.UTC(dateParts.year, dateParts.month - 1, 1));
  const nextMonthStart = new Date(Date.UTC(dateParts.year, dateParts.month, 1));
  const localMidnightToUtc = date => {
    const wallClockUtc = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
      timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
    }).formatToParts(new Date(wallClockUtc))
      .filter(part => part.type !== "literal").map(part => [part.type, Number(part.value)]));
    const observedWallClock = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    return wallClockUtc - (observedWallClock - wallClockUtc);
  };
  return { start: localMidnightToUtc(monthStart), end: localMidnightToUtc(nextMonthStart) };
}

