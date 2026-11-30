// Tunable constants for the travel-time model.
// The first three are the same values the original project's planner.js uses
// (server/planner.js: "~35 km/h + 0.4 min dwell", METRO_BUF = 3).
// CMRL does not publish live train positions, so time is always an ESTIMATE.

export const CONFIG = {
  AVG_SPEED_KMH: 35,        // average running speed between stations
  DWELL_MIN_PER_STOP: 0.4,  // time the train stands at each station
  BOARDING_BUFFER_MIN: 3,   // walk to platform; also added at every interchange
  TIMEZONE: 'Asia/Kolkata', // CMRL timetable is in IST
  CURRENCY_LABEL: 'Rs'      // ASCII on purpose: prints correctly in every Windows console
}
