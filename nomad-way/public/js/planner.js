/*
 * Nomad Way — Trip Planner engine.
 * Shared by the browser (window.NomadPlanner) and the Node.js server (require).
 * Builds a day-by-day route from predefined route templates.
 *
 * Rules (v2):
 *  - Overnight stops get several days depending on the travel style, so the traveller does not move every day
 *    (relaxed ≈ 3 days per place, balanced ≈ 2, active ≈ 1; hard places +1).
 *  - Small sights (easy historic places such as Burana Tower) are visited "on the way" during a transfer day,
 *    without an overnight stay.
 *  - Trips that start in Bishkek end with a return day to Bishkek (≥ 4 days) or a return drive on the last day.
 *  - Distances include the detours to "on the way" sights and the way back.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.NomadPlanner = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var TOTAL_DAYS = { '1-3': 3, '4-7': 7, '8-14': 12, '14+': 18 };
  var ROAD_FACTOR = 1.35;   // straight line → road distance
  var AVG_SPEED = 55;       // km/h on mountain roads
  var HUB = 'bishkek';      // where international flights arrive
  var INTEREST_MATCH = {
    nature: function (d) { return has(d.categories, 'nature') || has(d.categories, 'relaxation'); },
    mountains: function (d) { return d.scene === 'mountain' || d.scene === 'snow' || has(d.categories, 'hiking'); },
    culture: function (d) { return has(d.categories, 'culture'); },
    adventure: function (d) { return has(d.categories, 'adventure'); }
  };

  function has(arr, v) { return Array.isArray(arr) && arr.indexOf(v) !== -1; }

  function rotate(arr, k) {
    if (!arr.length) return arr;
    k = k % arr.length;
    return arr.slice(k).concat(arr.slice(0, k));
  }

  function haversineKm(a, b) {
    var R = 6371, toRad = Math.PI / 180;
    var dLat = (b.lat - a.lat) * toRad, dLng = (b.lng - a.lng) * toRad;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(a.lat * toRad) * Math.cos(b.lat * toRad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function roadKm(a, b) { return Math.round(haversineKm(a, b) * ROAD_FACTOR); }
  function hoursFor(km) { return Math.max(0.5, Math.round(km / AVG_SPEED * 2) / 2); }

  function interestScore(d, interests) {
    var s = 0;
    interests.forEach(function (i) { if (INTEREST_MATCH[i] && INTEREST_MATCH[i](d)) s += 1; });
    return s;
  }

  // A small sight that takes a couple of hours: seen during a transfer, no overnight stay.
  function isQuickSight(d) { return d.scene === 'historic' && d.difficulty === 'easy'; }

  // Fewest days worth a hotel change: only the active style moves on after one day.
  function minStay(d, style) { return style === 'active' && d.difficulty !== 'hard' ? 1 : 2; }

  // Days to spend at an overnight stop.
  function stayDays(d, style, isStart) {
    if (isStart) return style === 'relaxed' ? 2 : 1;
    var hard = d.difficulty === 'hard' ? 1 : 0;
    if (style === 'relaxed') return 3;
    if (style === 'active') return 1 + hard;
    return 2 + hard; // balanced
  }

  /**
   * @param {object} input  { duration, interests[], season, style }
   * @param {Array} destinations
   * @param {Array} templates
   */
  function generate(input, destinations, templates) {
    input = input || {};
    var duration = TOTAL_DAYS[input.duration] ? input.duration : '4-7';
    var interests = (Array.isArray(input.interests) && input.interests.length ? input.interests : ['nature'])
      .filter(function (i) { return INTEREST_MATCH[i]; });
    if (!interests.length) interests = ['nature'];
    var season = ['spring', 'summer', 'autumn', 'winter'].indexOf(input.season) !== -1 ? input.season : 'summer';
    var style = ['relaxed', 'balanced', 'active'].indexOf(input.style) !== -1 ? input.style : 'balanced';
    var totalDays = TOTAL_DAYS[duration];

    var bySlug = {};
    destinations.forEach(function (d) { bySlug[d.slug] = d; });

    // 1. Pick the best template for this duration.
    var candidates = templates.filter(function (t) { return t.duration === duration; });
    if (!candidates.length) candidates = templates.slice();
    var best = null, bestScore = -Infinity;
    candidates.forEach(function (t) {
      var stops = t.stops.map(function (s) { return bySlug[s]; }).filter(Boolean);
      var inSeason = stops.filter(function (d) { return has(d.seasons, season); });
      var overlap = interests.filter(function (i) { return has(t.interests, i); }).length;
      var interestHits = inSeason.reduce(function (acc, d) { return acc + interestScore(d, interests); }, 0);
      var score = overlap * 4 + interestHits + (inSeason.length / Math.max(stops.length, 1)) * 3;
      if (score > bestScore) { bestScore = score; best = t; }
    });

    // 2. In-season stops of the template (template order = travel order).
    var pool = best.stops.map(function (s, idx) { return { d: bySlug[s], order: idx }; })
      .filter(function (x) { return x.d && has(x.d.seasons, season); });
    var start = pool.filter(function (x) { return x.d.slug === best.start; })[0] || null;
    var rest = pool.filter(function (x) { return x !== start; });

    // A dedicated last day for the drive back to Bishkek (only for trips of 4+ days that start there).
    var returnsToHub = !!(start && start.d.slug === HUB);
    var reserveReturnDay = returnsToHub && totalDays >= 4;
    var budget = totalDays - (reserveReturnDay ? 1 : 0);

    // 3. Rank the other stops by interest; pick until the day budget is used.
    rest.sort(function (a, b) {
      var sa = interestScore(a.d, interests) * 3 + (a.d.featured ? 1 : 0);
      var sb = interestScore(b.d, interests) * 3 + (b.d.featured ? 1 : 0);
      if (style === 'relaxed') { sa -= a.d.difficulty === 'hard' ? 2 : 0; sb -= b.d.difficulty === 'hard' ? 2 : 0; }
      if (style === 'active') { sa += a.d.difficulty === 'hard' ? 1 : 0; sb += b.d.difficulty === 'hard' ? 1 : 0; }
      return sb - sa || a.order - b.order;
    });

    var chosen = [], used = 0;
    if (start) { var sd = Math.min(stayDays(start.d, style, true), budget); chosen.push({ d: start.d, order: start.order, days: sd }); used += sd; }
    rest.forEach(function (x) {
      if (isQuickSight(x.d)) { chosen.push({ d: x.d, order: x.order, days: 0, quick: true }); return; }
      var want = stayDays(x.d, style, false), left = budget - used;
      if (left <= 0) return;
      // Squeeze the last place in with fewer days rather than leaving a gap — but not below a sensible stay.
      var minDays = minStay(x.d, style);
      var days = Math.min(want, left);
      if (days < minDays) return;
      chosen.push({ d: x.d, order: x.order, days: days }); used += days;
    });
    chosen.sort(function (a, b) { return a.order - b.order; });

    // Quick sights are kept only between two overnight stops (then they are seen "on the way").
    // A quick sight at the very end gets one day if there is room, otherwise it is dropped.
    var overnight = chosen.filter(function (c) { return !c.quick; });
    if (!overnight.length && chosen.length) { chosen[0].quick = false; chosen[0].days = budget; used = budget; overnight = [chosen[0]]; }
    var lastOvernightOrder = overnight.length ? overnight[overnight.length - 1].order : -1;
    chosen = chosen.filter(function (c) {
      if (!c.quick) return true;
      if (c.order < lastOvernightOrder) return true;
      if (used < budget) { c.quick = false; c.days = 1; used += 1; return true; }
      return false;
    });
    if (start) chosen.sort(function (a, b) { return (a.d === start.d ? -1 : b.d === start.d ? 1 : a.order - b.order); });

    // 4. Work out transfers: day trips (≤ 40 km from the current base, no hotel change),
    //    long drives (≥ 520 km need a night on the road) and the way back.
    var DAYTRIP_KM = 50, LONG_KM = 520, hub = bySlug[HUB];
    function layout(list) {
      var segs = [], base = null, via = [], transits = 0, daysUsed = 0;
      list.forEach(function (c) {
        if (c.quick) { via.push(c.d); return; }
        var seg = { c: c, days: c.days, via: via, km: 0, daytrip: false, transit: false };
        via = [];
        if (base) {
          var path = [base.c.d].concat(seg.via, [c.d]);
          for (var p = 1; p < path.length; p++) seg.km += roadKm(path[p - 1], path[p]);
          if (!seg.via.length && seg.km <= DAYTRIP_KM) { seg.daytrip = true; seg.days = 1; seg.km = roadKm(base.c.d, c.d) * 2; }
          else if (seg.km >= LONG_KM || hoursFor(seg.km) + seg.via.length > 9.5) { seg.transit = true; transits++; }
        }
        seg.from = base ? base.c.d : null;
        if (!seg.daytrip) base = seg;
        segs.push(seg);
        daysUsed += seg.days;
      });
      var backSeg = null;
      if (returnsToHub && base && base.c.d.slug !== HUB) {
        backSeg = { from: base.c.d, km: roadKm(base.c.d, hub) };
        backSeg.transit = reserveReturnDay && backSeg.km >= LONG_KM;
        if (backSeg.transit) transits++;
      }
      return { segs: segs, back: backSeg, used: daysUsed + transits };
    }
    var lay = layout(chosen);
    // Too many days (because of nights on the road)? Shorten the longest stays, then drop the last place.
    var guard = 0;
    while (lay.used > budget && guard++ < 50) {
      var cands = lay.segs.filter(function (sg) { return !sg.daytrip && sg.c !== chosen[0] && sg.c.days > (sg.c.d.difficulty === 'hard' ? 2 : 1); })
        .sort(function (a, b) { return b.c.days - a.c.days; });
      if (cands.length) cands[0].c.days -= 1;
      else {
        var lastIdx = -1;
        chosen.forEach(function (c, i) { if (!c.quick && i > 0) lastIdx = i; });
        if (lastIdx < 0) break;
        chosen = chosen.slice(0, lastIdx).filter(function (c, i, arr) { return !c.quick || arr.slice(i + 1).some(function (x) { return !x.quick; }); });
      }
      lay = layout(chosen);
    }

    // Days freed by day trips: try to fit more places of the template before adding free days.
    rest.forEach(function (x) {
      if (isQuickSight(x.d) || chosen.some(function (c) { return c.d === x.d; })) return;
      var left = budget - lay.used, minDays = minStay(x.d, style);
      if (left < minDays) return;
      var trial = chosen.concat([{ d: x.d, order: x.order, days: Math.min(stayDays(x.d, style, false), left) }]);
      trial.sort(function (a, b) { return (start && a.d === start.d ? -1 : start && b.d === start.d ? 1 : a.order - b.order); });
      var tl = layout(trial);
      if (tl.used <= budget) { chosen = trial; lay = tl; }
    });

    // 5. Leftover days become free days at relaxing places / towns (preferably not the start city).
    var leftover = budget - lay.used;
    var stays = lay.segs.filter(function (sg) { return !sg.daytrip; });
    stays.forEach(function (sg) { sg.extra = 0; });
    if (leftover > 0 && stays.length) {
      var prefs = stays.slice().sort(function (a, b) {
        var ra = (has(a.c.d.categories, 'relaxation') ? 2 : 0) + (a.c.d.scene === 'city' ? 1 : 0) - (a === stays[0] && stays.length > 1 ? 3 : 0);
        var rb = (has(b.c.d.categories, 'relaxation') ? 2 : 0) + (b.c.d.scene === 'city' ? 1 : 0) - (b === stays[0] && stays.length > 1 ? 3 : 0);
        return rb - ra;
      });
      for (var k = 0; k < leftover; k++) { var sg0 = prefs[k % prefs.length]; sg0.days += 1; sg0.extra += 1; }
    }

    // 6. Build the day-by-day plan.
    var plan = [], day = 1, totalKm = 0;
    function drive(from, km, viaList) {
      var t = { from: from.slug, km: km, hours: hoursFor(km) + (viaList ? viaList.length : 0) };
      if (viaList && viaList.length) t.via = viaList.map(function (v) { return v.slug; });
      return t;
    }
    lay.segs.forEach(function (sg, idx) {
      var d = sg.c.d;
      if (sg.daytrip) {
        totalKm += sg.km;
        var tr = drive(sg.from, sg.km); tr.daytrip = true;
        plan.push({ day: day++, slug: d.slug, kind: 'daytrip', travel: tr, activities: (d.activities || []).slice(0, 3) });
        return;
      }
      var arriveTravel = null;
      if (sg.from) {
        totalKm += sg.km;
        if (sg.transit) {
          var first = Math.round(sg.km / 2);
          plan.push({ day: day++, slug: d.slug, kind: 'transit', travel: drive(sg.from, first, sg.via), activities: [] });
          arriveTravel = { from: sg.from.slug, km: sg.km - first, hours: hoursFor(sg.km - first), continued: true };
        } else arriveTravel = drive(sg.from, sg.km, sg.via);
      }
      for (var i = 0; i < sg.days; i++) {
        var isExtra = sg.extra && i >= sg.days - sg.extra;
        plan.push({
          day: day++,
          slug: d.slug,
          kind: i === 0 ? (idx === 0 && !sg.from ? 'start' : 'arrive') : (isExtra ? 'free' : 'explore'),
          travel: i === 0 ? arriveTravel : null,
          activities: isExtra ? [] : rotate(d.activities || [], i * 2).slice(0, 3)
        });
      }
    });

    // 7. The way back to Bishkek.
    var back = null;
    if (lay.back) {
      var bk = lay.back;
      totalKm += bk.km;
      back = { from: bk.from.slug, to: HUB, km: bk.km, hours: hoursFor(bk.km) };
      if (reserveReturnDay) {
        if (bk.transit) {
          var half = Math.round(bk.km / 2);
          plan.push({ day: day++, slug: HUB, kind: 'transit', travel: { from: bk.from.slug, km: half, hours: hoursFor(half) }, activities: [] });
          plan.push({ day: day++, slug: HUB, kind: 'return', travel: { from: bk.from.slug, km: bk.km - half, hours: hoursFor(bk.km - half), continued: true }, activities: [] });
        } else {
          plan.push({ day: day++, slug: HUB, kind: 'return', travel: { from: bk.from.slug, km: bk.km, hours: back.hours }, activities: [] });
        }
      } else if (plan.length) {
        plan[plan.length - 1].back = back; // short trip: drive back in the evening of the last day
      }
    } else if (reserveReturnDay) {
      // Already in Bishkek at the end: the last day is a departure day there.
      plan.push({ day: day++, slug: HUB, kind: 'return', travel: null, activities: [] });
    }

    var visited = chosen.filter(function (c) { return !c.quick || lay.segs.some(function (sg) { return sg.via.indexOf(c.d) !== -1; }); });
    return {
      input: { duration: duration, interests: interests, season: season, style: style },
      template: { id: best.id, title: best.title, summary: best.summary },
      totalDays: totalDays,
      totalKm: totalKm,
      // Visited places in travel order (quick sights have days: 0)
      stops: visited.map(function (c) {
        var sg = lay.segs.filter(function (x) { return x.c === c; })[0];
        return { slug: c.d.slug, days: sg ? sg.days : 0, lat: c.d.lat, lng: c.d.lng, via: !!c.quick, daytrip: !!(sg && sg.daytrip) };
      }),
      back: back,
      days: plan,
      createdAt: new Date().toISOString()
    };
  }

  return { generate: generate, haversineKm: haversineKm, TOTAL_DAYS: TOTAL_DAYS };
});
