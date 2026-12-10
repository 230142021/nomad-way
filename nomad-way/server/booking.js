'use strict';
// Tour booking rules: price, dates, season check, status changes.
// The server always rebuilds the route from the planner answers, so the client cannot send a fake plan or price.
const planner = require('../public/js/planner');

const CURRENCY = 'KGS';
// Per person per day: accommodation, meals, guide. Children under 12 pay half.
const DAY_RATE = { relaxed: 5000, balanced: 4500, active: 4000 };
const CHILD_FACTOR = 0.5;
// Transport: one vehicle per 6 travellers, priced per km.
const SEATS_PER_VEHICLE = 6;
const KM_RATE = 30;

const MIN_DAYS_AHEAD = 3;     // a booking needs at least 3 days to organise
const MAX_DAYS_AHEAD = 365;
const CANCEL_DAYS_BEFORE = 2; // the traveller can cancel until 2 days before the start
const MAX_PEOPLE = 20;

const STATUSES = ['pending', 'confirmed', 'rejected', 'cancelled', 'completed'];
const FINAL = ['rejected', 'cancelled', 'completed'];
// Allowed status changes by the admin
const ADMIN_TRANSITIONS = {
  pending: ['confirmed', 'rejected', 'cancelled'],
  confirmed: ['completed', 'cancelled'],
  rejected: [], cancelled: [], completed: []
};

const SEASON_OF_MONTH = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'];

// Today's date in Bishkek (UTC+6) as YYYY-MM-DD
function todayBishkek(now) {
  const d = new Date((now || Date.now()) + 6 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}
function addDays(ymd, n) {
  const d = new Date(ymd + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function daysBetween(a, b) { return Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000); }
function isYmd(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}
function seasonOf(ymd) { return SEASON_OF_MONTH[Number(ymd.slice(5, 7)) - 1]; }

function int(v, def) { const n = Number(v); return Number.isInteger(n) ? n : def; }

// Checks the booking input. Returns { value, errors: [{ field, code, message, ...extra }] }.
// `input` is the planner answers (plan.input), `plan` is rebuilt by the caller.
function checkRequest(body, plan, now) {
  const errors = [];
  const add = (field, code, message, extra) => errors.push(Object.assign({ field, code, message }, extra || {}));
  const startDate = String(body.startDate || '');
  const adults = int(body.adults, NaN), children = int(body.children == null ? 0 : body.children, NaN);

  if (!isYmd(startDate)) add('startDate', 'INVALID_DATE', 'startDate must be a date YYYY-MM-DD');
  else {
    const today = todayBishkek(now), ahead = daysBetween(today, startDate);
    if (ahead < MIN_DAYS_AHEAD) add('startDate', 'DATE_TOO_SOON', `The trip can start at the earliest on ${addDays(today, MIN_DAYS_AHEAD)}`, { earliest: addDays(today, MIN_DAYS_AHEAD) });
    else if (ahead > MAX_DAYS_AHEAD) add('startDate', 'DATE_TOO_FAR', 'Bookings are accepted up to one year ahead');
    else if (plan && seasonOf(startDate) !== plan.input.season) {
      add('startDate', 'SEASON_MISMATCH', `This route was built for ${plan.input.season}, but ${startDate} is ${seasonOf(startDate)}. Pick dates in ${plan.input.season} or rebuild the route for ${seasonOf(startDate)}.`,
        { routeSeason: plan.input.season, dateSeason: seasonOf(startDate) });
    }
  }
  if (!(adults >= 1 && adults <= MAX_PEOPLE)) add('adults', 'INVALID_PEOPLE', `adults must be 1–${MAX_PEOPLE}`);
  if (!(children >= 0 && children <= MAX_PEOPLE)) add('children', 'INVALID_PEOPLE', 'children must be 0 or more');
  if (adults >= 1 && children >= 0 && adults + children > MAX_PEOPLE) add('children', 'TOO_MANY_PEOPLE', `At most ${MAX_PEOPLE} travellers per booking`);
  return { value: { startDate, adults, children }, errors };
}

function quote(plan, startDate, adults, children) {
  const style = plan.input.style;
  const rate = DAY_RATE[style] || DAY_RATE.balanced;
  const days = plan.totalDays;
  const people = adults + children;
  const vehicles = Math.max(1, Math.ceil(people / SEATS_PER_VEHICLE));
  const stay = Math.round(days * (adults * rate + children * rate * CHILD_FACTOR));
  const transport = Math.round(plan.totalKm * KM_RATE * vehicles);
  const total = Math.round((stay + transport) / 100) * 100;
  return {
    startDate,
    endDate: isYmd(startDate) ? addDays(startDate, days - 1) : null,
    days, nights: days - 1,
    adults, children, vehicles,
    currency: CURRENCY,
    breakdown: { dayRate: rate, childRate: Math.round(rate * CHILD_FACTOR), stay, km: plan.totalKm, kmRate: KM_RATE, transport },
    total
  };
}

// Rebuilds the plan from the planner answers. Accepts { plan } (uses plan.input) or { input }.
function rebuildPlan(body, destinations, templates) {
  const input = (body.plan && body.plan.input) || body.input;
  if (!input || typeof input !== 'object') return null;
  return planner.generate(input, destinations, templates);
}

function canUserCancel(b, now) {
  if (b.status !== 'pending' && b.status !== 'confirmed') return { ok: false, code: 'FINAL_STATUS' };
  const start = typeof b.start_date === 'string' ? b.start_date.slice(0, 10) : new Date(b.start_date).toISOString().slice(0, 10);
  if (daysBetween(todayBishkek(now), start) < CANCEL_DAYS_BEFORE) return { ok: false, code: 'TOO_LATE' };
  return { ok: true };
}

module.exports = {
  CURRENCY, DAY_RATE, KM_RATE, SEATS_PER_VEHICLE, MIN_DAYS_AHEAD, CANCEL_DAYS_BEFORE, MAX_PEOPLE,
  STATUSES, FINAL, ADMIN_TRANSITIONS,
  todayBishkek, addDays, seasonOf, isYmd, checkRequest, quote, rebuildPlan, canUserCancel
};
