/**
 * ============================================================================
 * TRELLANO AI SOLUTIONS — Trellano AI Assistant Google Workspace Adapter
 * ============================================================================
 *
 * Dedicated Google Apps Script Web App for Trellano AI Assistant:
 * - Resolves business timezone directly from Google Calendar when not explicitly supplied
 * - Checks real Google Calendar availability (explicit calendar availability events + FreeBusy)
 * - Creates real consultation events on Google Calendar WITHOUT adding email attendees
 *   or sending automated email invitations (sendUpdates: 'none', sendInvites: false)
 * - Looks up existing visitor appointments strictly scoped by verified email
 * - Updates, reschedules, or cancels existing Google Calendar appointments under LockService
 * - Protects concurrent slot booking with LockService
 * - Prevents duplicate Calendar events using `bookingRequestId` metadata
 * - Maintains ONE clean lead record per enquiry live in Google Sheets:
 *   Spreadsheet: "Trellano AI Concierge – Visitor Enquiries"
 *   Tab:         "Leads" (exact 20 columns in strict order)
 * - Updates that same lead row live when visitor details change or appointments are booked/updated/cancelled
 * - Enforces HMAC-SHA256 (UTF-8) server-to-server signature + timestamp + nonce replay guard
 *
 * REQUIRED SCRIPT PROPERTIES (Project Settings -> Script Properties):
 * - CONCIERGE_CALENDAR_ID         Target Google Calendar ID
 * - CONCIERGE_SHEET_ID            Target Google Spreadsheet ID
 * - CONCIERGE_BOOKING_HMAC_SECRET Strong shared secret for HMAC-SHA256 verification
 *
 * OPTIONAL SCRIPT PROPERTIES:
 * - CONCIERGE_LEADS_TAB           Default: "Leads"
 * - CONCIERGE_WEEKLY_AVAILABILITY_JSON Optional fallback weekly hours JSON
 */

var LEADS_COLUMNS = [
  'Lead ID',
  'Created At',
  'Visitor Name',
  'Email',
  'Phone',
  'Business Name',
  'Website',
  'Industry',
  'Service Interested In',
  'Business Problem / Requirements',
  'Existing Software / CRM',
  'Conversation Summary',
  'Appointment Requested',
  'Appointment Date',
  'Appointment Time',
  'Visitor Timezone',
  'Calendar Event ID',
  'Booking Status',
  'Lead Status',
  'Source',
];

var MAX_SKEW_MS = 5 * 60 * 1000; // 5-minute replay window

var DEFAULT_CALENDAR_WEEKLY_WINDOW = {
  sun: { enabled: false, start: '', end: '' },
  mon: { enabled: true, start: '08:00', end: '21:00' },
  tue: { enabled: true, start: '08:00', end: '21:00' },
  wed: { enabled: true, start: '08:00', end: '21:00' },
  thu: { enabled: true, start: '08:00', end: '21:00' },
  fri: { enabled: true, start: '08:00', end: '21:00' },
  sat: { enabled: true, start: '08:00', end: '21:00' },
};

function doGet() {
  var props = PropertiesService.getScriptProperties();
  var calendarId = (props.getProperty('CONCIERGE_CALENDAR_ID') || '').trim();
  var sheetId = (props.getProperty('CONCIERGE_SHEET_ID') || '').trim();
  var leadsTab = (props.getProperty('CONCIERGE_LEADS_TAB') || 'Leads').trim();
  var hmacReady = Boolean((props.getProperty('CONCIERGE_BOOKING_HMAC_SECRET') || '').trim());
  var calTz = calendarId ? resolveBusinessTimezone(calendarId, '') : '';

  return jsonOut({
    status: 'ONLINE',
    service: 'Trellano AI Assistant Workspace Adapter',
    version: '2.0-calendar-driven',
    configured: Boolean(calendarId && sheetId && hmacReady),
    hasCalendarId: Boolean(calendarId),
    hasSheetId: Boolean(sheetId),
    calendarTimezone: calTz,
    leadsTab: leadsTab,
    hasHmacSecret: hmacReady,
    supportedActions: [
      'checkAvailability',
      'createAppointment',
      'lookupAppointments',
      'updateAppointment',
      'saveLead',
      'updateLead',
    ],
    timestamp: new Date().toISOString(),
  });
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonOut({ success: false, code: 'EMPTY_PAYLOAD', error: 'Missing request body.' });
    }

    var envelope;
    try {
      envelope = JSON.parse(e.postData.contents);
    } catch (parseErr) {
      return jsonOut({ success: false, code: 'INVALID_JSON', error: 'Malformed JSON body.' });
    }

    // 1. Authenticate server-to-server HMAC-SHA256 request + timestamp + nonce
    var authResult = verifySignedRequest(envelope);
    if (!authResult.valid) {
      return jsonOut({
        success: false,
        code: authResult.code,
        error: authResult.error,
      });
    }

    // 2. Reject any attempt to override configured Calendar ID or Spreadsheet ID
    var payload = envelope.payload || {};
    if (payload.calendarId || payload.spreadsheetId || envelope.calendarId || envelope.spreadsheetId) {
      return jsonOut({
        success: false,
        code: 'FORBIDDEN_RESOURCE_OVERRIDE',
        error: 'Calendar and Spreadsheet targets are restricted to server configuration.',
      });
    }

    var props = PropertiesService.getScriptProperties();
    var calendarId = (props.getProperty('CONCIERGE_CALENDAR_ID') || '').trim();
    var sheetId = (props.getProperty('CONCIERGE_SHEET_ID') || '').trim();
    var leadsTab = (props.getProperty('CONCIERGE_LEADS_TAB') || 'Leads').trim();

    if (!calendarId || !sheetId) {
      return jsonOut({
        success: false,
        code: 'ADAPTER_NOT_CONFIGURED',
        error: 'CONCIERGE_CALENDAR_ID or CONCIERGE_SHEET_ID is not set in Script Properties.',
      });
    }

    var action = String(envelope.action || '');
    if (action === 'checkAvailability') {
      return jsonOut(handleCheckAvailability(calendarId, payload));
    }
    if (action === 'createAppointment') {
      return jsonOut(handleCreateAppointment(calendarId, sheetId, leadsTab, payload));
    }
    if (action === 'lookupAppointments') {
      return jsonOut(handleLookupAppointments(calendarId, sheetId, leadsTab, payload));
    }
    if (action === 'updateAppointment') {
      return jsonOut(handleUpdateAppointment(calendarId, sheetId, leadsTab, payload));
    }
    if (action === 'saveLead') {
      return jsonOut(handleSaveLead(sheetId, leadsTab, payload));
    }
    if (action === 'updateLead') {
      return jsonOut(handleUpdateLead(sheetId, leadsTab, payload));
    }

    return jsonOut({
      success: false,
      code: 'UNSUPPORTED_ACTION',
      error: 'Unsupported concierge adapter action: ' + action,
    });
  } catch (err) {
    Logger.log('[ConciergeBooking] Fatal error: ' + err.toString());
    return jsonOut({
      success: false,
      code: 'ADAPTER_INTERNAL_ERROR',
      error: 'Apps Script adapter encountered an unexpected error.',
    });
  }
}

/**
 * Verifies HMAC-SHA256 signature (UTF-8) over `${timestamp}.${nonce}.${action}.${payloadJson}`,
 * enforces 5-minute timestamp window, and prevents nonce replay via CacheService.
 */
function verifySignedRequest(envelope) {
  var props = PropertiesService.getScriptProperties();
  var secret = (props.getProperty('CONCIERGE_BOOKING_HMAC_SECRET') || '').trim();
  if (!secret) {
    return { valid: false, code: 'MISSING_HMAC_SECRET', error: 'CONCIERGE_BOOKING_HMAC_SECRET is missing.' };
  }

  var timestamp = Number(envelope.timestamp);
  var nonce = String(envelope.nonce || '').trim();
  var action = String(envelope.action || '').trim();
  var payloadJson = String(envelope.payloadJson || '');
  var signature = String(envelope.signature || '').trim().toLowerCase();

  if (!timestamp || !nonce || !action || !payloadJson || !signature) {
    return { valid: false, code: 'MISSING_AUTH_FIELDS', error: 'Signed authentication fields are incomplete.' };
  }

  var nowMs = Date.now();
  if (Math.abs(nowMs - timestamp) > MAX_SKEW_MS) {
    return { valid: false, code: 'EXPIRED_REQUEST_TIMESTAMP', error: 'Request timestamp expired.' };
  }

  var signingBase = timestamp + '.' + nonce + '.' + action + '.' + payloadJson;
  var digestBytes = Utilities.computeHmacSha256Signature(
    signingBase,
    secret,
    Utilities.Charset.UTF_8
  );
  var expectedHex = bytesToHex(digestBytes);

  if (!timingSafeEqualHex(expectedHex, signature)) {
    return { valid: false, code: 'INVALID_HMAC_SIGNATURE', error: 'HMAC signature verification failed.' };
  }

  // Anti-replay nonce cache (valid for 6 minutes, covering the 5-minute window)
  var cache = CacheService.getScriptCache();
  var cacheKey = 'concierge_nonce_' + nonce;
  if (cache.get(cacheKey)) {
    return { valid: false, code: 'REPLAY_NONCE_REJECTED', error: 'Duplicate request nonce rejected.' };
  }
  cache.put(cacheKey, '1', 360);

  try {
    envelope.payload = JSON.parse(payloadJson);
  } catch (err) {
    return { valid: false, code: 'INVALID_SIGNED_PAYLOAD', error: 'Signed payload JSON could not be parsed.' };
  }

  return { valid: true };
}

function bytesToHex(bytes) {
  var out = [];
  for (var i = 0; i < bytes.length; i++) {
    var v = (bytes[i] + 256) % 256;
    out.push(('0' + v.toString(16)).slice(-2));
  }
  return out.join('');
}

function timingSafeEqualHex(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function isValidIanaTimezone(tz) {
  if (!tz || typeof tz !== 'string') return false;
  try {
    var formatted = Utilities.formatDate(new Date(), tz, 'Z');
    return Boolean(formatted);
  } catch (e) {
    return false;
  }
}

function getCalendarOrThrow(calendarId) {
  var cal = CalendarApp.getCalendarById(calendarId);
  if (!cal) {
    throw new Error('CALENDAR_NOT_FOUND');
  }
  return cal;
}

/**
 * Resolves the business timezone directly from the target Google Calendar when not
 * explicitly provided by the backend server.
 */
function resolveBusinessTimezone(calendarId, requestedTz) {
  var cleanReq = String(requestedTz || '').trim();
  if (cleanReq && isValidIanaTimezone(cleanReq)) {
    return cleanReq;
  }

  try {
    if (typeof Calendar !== 'undefined' && Calendar.Calendars && typeof Calendar.Calendars.get === 'function') {
      var calMeta = Calendar.Calendars.get(calendarId);
      if (calMeta && calMeta.timeZone && isValidIanaTimezone(calMeta.timeZone)) {
        return calMeta.timeZone;
      }
    }
  } catch (e) {
    Logger.log('[ConciergeBooking] Calendar.Calendars.get fallback: ' + e.toString());
  }

  try {
    var cal = CalendarApp.getCalendarById(calendarId);
    if (cal) {
      var tz = cal.getTimeZone();
      if (tz && isValidIanaTimezone(tz)) {
        return tz;
      }
    }
  } catch (e2) {
    Logger.log('[ConciergeBooking] CalendarApp.getTimeZone fallback: ' + e2.toString());
  }

  var scriptTz = Session.getScriptTimeZone();
  return isValidIanaTimezone(scriptTz) ? scriptTz : 'UTC';
}

function isAvailabilityWindowEventTitle(title) {
  var t = String(title || '').trim();
  if (!t) return false;
  if (/^Trellano AI Consultation/i.test(t)) return false;
  return /\b(availab|open\s*slot|booking\s*hours|consultation\s*hours|discovery\s*call\s*avail|office\s*hours|bookable)\b/i.test(t);
}

/**
 * Reads explicit availability-window events from Google Calendar (e.g., recurring "Available" /
 * "Booking Hours" / transparent availability events) if the owner created them on the calendar.
 * Also returns the list of busy events (excluding availability-window markers and optionally excluding a specific eventId).
 */
function inspectCalendarAvailabilityAndBusy(calendarId, rangeStart, rangeEnd, excludeEventId) {
  var availabilityWindows = [];
  var busyWindows = [];
  var excludeIdClean = String(excludeEventId || '').trim();

  var usedAdvancedList = false;
  try {
    if (typeof Calendar !== 'undefined' && Calendar.Events && typeof Calendar.Events.list === 'function') {
      var pageToken = null;
      do {
        var opts = {
          timeMin: rangeStart.toISOString(),
          timeMax: rangeEnd.toISOString(),
          singleEvents: true,
          orderBy: 'startTime',
          maxResults: 250,
        };
        if (pageToken) opts.pageToken = pageToken;
        var res = Calendar.Events.list(calendarId, opts);
        var items = res.items || [];
        for (var i = 0; i < items.length; i++) {
          var item = items[i];
          if (!item || item.status === 'cancelled') continue;
          if (excludeIdClean && String(item.id || '') === excludeIdClean) continue;
          if (!item.start || !item.end) continue;

          var isAllDay = Boolean(item.start.date && !item.start.dateTime);
          var startMs = new Date(item.start.dateTime || item.start.date + 'T00:00:00Z').getTime();
          var endMs = new Date(item.end.dateTime || item.end.date + 'T00:00:00Z').getTime();
          if (isNaN(startMs) || isNaN(endMs) || endMs <= startMs) continue;

          var title = String(item.summary || '');
          var isTransparent = item.transparency === 'transparent';

          if (!isAllDay && isAvailabilityWindowEventTitle(title)) {
            availabilityWindows.push({ startMs: startMs, endMs: endMs, title: title });
            continue;
          }

          if (isTransparent) {
            continue;
          }

          busyWindows.push({ startMs: startMs, endMs: endMs, id: item.id });
        }
        pageToken = res.nextPageToken || null;
      } while (pageToken);
      usedAdvancedList = true;
    }
  } catch (listErr) {
    Logger.log('[ConciergeBooking] Calendar.Events.list fallback: ' + listErr.toString());
  }

  if (!usedAdvancedList) {
    var cal = getCalendarOrThrow(calendarId);
    var events = cal.getEvents(rangeStart, rangeEnd);
    for (var j = 0; j < events.length; j++) {
      var ev = events[j];
      if (excludeIdClean && String(ev.getId() || '') === excludeIdClean) continue;
      if (ev.getMyStatus && ev.getMyStatus() === CalendarApp.GuestStatus.NO) continue;

      var evStart = ev.getStartTime().getTime();
      var evEnd = ev.getEndTime().getTime();
      var evTitle = String(ev.getTitle() || '');

      if (!ev.isAllDayEvent() && isAvailabilityWindowEventTitle(evTitle)) {
        availabilityWindows.push({ startMs: evStart, endMs: evEnd, title: evTitle });
        continue;
      }

      if (ev.isAllDayEvent() && !/\b(out of office|ooo|unavailable|holiday|blocked|vacation)\b/i.test(evTitle)) {
        continue;
      }

      busyWindows.push({ startMs: evStart, endMs: evEnd, id: ev.getId() });
    }
  }

  // Merge FreeBusy busy intervals as an additional authoritative check (unless excluding an event being rescheduled)
  if (!excludeIdClean) {
    try {
      if (typeof Calendar !== 'undefined' && Calendar.Freebusy && typeof Calendar.Freebusy.query === 'function') {
        var fb = Calendar.Freebusy.query({
          timeMin: rangeStart.toISOString(),
          timeMax: rangeEnd.toISOString(),
          items: [{ id: calendarId }],
        });
        var fbList = (fb.calendars && fb.calendars[calendarId] && fb.calendars[calendarId].busy) || [];
        for (var k = 0; k < fbList.length; k++) {
          var bStart = new Date(fbList[k].start).getTime();
          var bEnd = new Date(fbList[k].end).getTime();
          if (isNaN(bStart) || isNaN(bEnd)) continue;
          // Do not treat an explicit availability-window event as busy
          var matchesAvailBlock = false;
          for (var a = 0; a < availabilityWindows.length; a++) {
            if (availabilityWindows[a].startMs === bStart && availabilityWindows[a].endMs === bEnd) {
              matchesAvailBlock = true;
              break;
            }
          }
          if (!matchesAvailBlock) {
            busyWindows.push({ startMs: bStart, endMs: bEnd });
          }
        }
      }
    } catch (fbErr) {
      Logger.log('[ConciergeBooking] FreeBusy merge skipped: ' + fbErr.toString());
    }
  }

  return {
    availabilityWindows: availabilityWindows,
    busyWindows: busyWindows,
  };
}

function getEffectiveWeeklyFallback(payload) {
  if (payload.weeklyAvailability && typeof payload.weeklyAvailability === 'object' && !payload.calendarDrivenAvailability) {
    return { map: payload.weeklyAvailability, source: 'weekly_json' };
  }

  var props = PropertiesService.getScriptProperties();
  var rawProp = (props.getProperty('CONCIERGE_WEEKLY_AVAILABILITY_JSON') || '').trim();
  if (rawProp) {
    try {
      var parsed = JSON.parse(rawProp);
      if (parsed && typeof parsed === 'object') {
        return { map: parsed, source: 'script_property_weekly_json' };
      }
    } catch (e) {}
  }

  if (payload.weeklyAvailability && typeof payload.weeklyAvailability === 'object') {
    return { map: payload.weeklyAvailability, source: 'google_calendar_freebusy' };
  }

  return { map: DEFAULT_CALENDAR_WEEKLY_WINDOW, source: 'google_calendar_freebusy' };
}

function handleCheckAvailability(calendarId, payload) {
  var businessTimezone = resolveBusinessTimezone(calendarId, payload.businessTimezone);
  var visitorTimezone = String(payload.visitorTimezone || businessTimezone).trim();
  var durationMinutes = Number(payload.durationMinutes || 30);
  var minNoticeHours = Number(payload.minNoticeHours || 4);
  var maxHorizonDays = Number(payload.maxHorizonDays || 21);
  var bufferMinutes = Number(payload.bufferMinutes || 15);
  var maxSlots = Math.min(5, Math.max(3, Number(payload.maxSlots || 5)));

  if (!isValidIanaTimezone(visitorTimezone) || !isValidIanaTimezone(businessTimezone)) {
    return {
      success: false,
      code: 'INVALID_TIMEZONE',
      error: 'Invalid IANA timezone supplied.',
    };
  }

  var startDateStr = String(payload.startDate || payload.requestedDate || '').trim();
  var endDateStr = String(payload.endDate || startDateStr).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDateStr)) {
    return {
      success: false,
      code: 'INVALID_DATE',
      error: 'Requested startDate must be YYYY-MM-DD.',
    };
  }

  var nowMs = Date.now();
  var earliestAllowedMs = nowMs + minNoticeHours * 3600 * 1000;
  var latestAllowedMs = nowMs + maxHorizonDays * 86400 * 1000;

  var scanStart = new Date(startDateStr + 'T00:00:00Z');
  scanStart.setUTCDate(scanStart.getUTCDate() - 1);
  var scanEnd = new Date((/^\d{4}-\d{2}-\d{2}$/.test(endDateStr) ? endDateStr : startDateStr) + 'T23:59:59Z');
  scanEnd.setUTCDate(scanEnd.getUTCDate() + 1);

  var calendarData;
  try {
    calendarData = inspectCalendarAvailabilityAndBusy(calendarId, scanStart, scanEnd, '');
  } catch (calErr) {
    return {
      success: false,
      code: 'CALENDAR_API_ERROR',
      error: 'Unable to query Google Calendar availability right now.',
    };
  }

  var availabilityWindows = calendarData.availabilityWindows;
  var busyWindows = calendarData.busyWindows;
  var useExplicitCalendarWindows = availabilityWindows.length > 0;
  var weeklyFallback = getEffectiveWeeklyFallback(payload);
  var availabilitySource = useExplicitCalendarWindows
    ? 'google_calendar_events'
    : weeklyFallback.source;

  var slots = [];
  var dayKeys = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  var durationMs = durationMinutes * 60 * 1000;
  var bufferMs = bufferMinutes * 60 * 1000;
  var stepMs = (durationMinutes === 20 ? 20 : 30) * 60 * 1000;

  var cursorMs = Math.ceil(Math.max(scanStart.getTime(), earliestAllowedMs) / stepMs) * stepMs;
  var hardStopMs = Math.min(scanEnd.getTime(), latestAllowedMs);

  while (cursorMs + durationMs <= hardStopMs && slots.length < maxSlots) {
    var candStart = new Date(cursorMs);
    var candEnd = new Date(cursorMs + durationMs);

    var bizDateOnlyStart = Utilities.formatDate(candStart, businessTimezone, 'yyyy-MM-dd');
    var bizDateOnlyEnd = Utilities.formatDate(candEnd, businessTimezone, 'yyyy-MM-dd');
    var inRequestedDateRange =
      bizDateOnlyStart === bizDateOnlyEnd &&
      bizDateOnlyStart >= startDateStr &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(endDateStr) || bizDateOnlyStart <= endDateStr);

    if (inRequestedDateRange) {
      var fitsOpenHours = false;

      if (useExplicitCalendarWindows) {
        for (var w = 0; w < availabilityWindows.length; w++) {
          if (cursorMs >= availabilityWindows[w].startMs && cursorMs + durationMs <= availabilityWindows[w].endMs) {
            fitsOpenHours = true;
            break;
          }
        }
      } else {
        var bizDayNum = Number(Utilities.formatDate(candStart, businessTimezone, 'u')) % 7;
        var dayCfg = weeklyFallback.map[dayKeys[bizDayNum]];
        if (dayCfg && dayCfg.enabled && dayCfg.start && dayCfg.end) {
          var startHhMm = Utilities.formatDate(candStart, businessTimezone, 'HH:mm');
          var endHhMm = Utilities.formatDate(candEnd, businessTimezone, 'HH:mm');
          if (startHhMm >= dayCfg.start && endHhMm <= dayCfg.end) {
            fitsOpenHours = true;
          }
        }
      }

      if (fitsOpenHours) {
        var hasConflict = false;
        for (var b = 0; b < busyWindows.length; b++) {
          var busy = busyWindows[b];
          if (cursorMs - bufferMs < busy.endMs && cursorMs + durationMs + bufferMs > busy.startMs) {
            hasConflict = true;
            break;
          }
        }

        if (!hasConflict) {
          slots.push({
            slotId: 'slot_' + candStart.toISOString(),
            startUtc: candStart.toISOString(),
            endUtc: candEnd.toISOString(),
            visitorTimezone: visitorTimezone,
            businessTimezone: businessTimezone,
          });
        }
      }
    }

    cursorMs += stepMs;
  }

  return {
    success: true,
    slots: slots,
    checkedAtUtc: new Date().toISOString(),
    consultationDurationMinutes: durationMinutes,
    visitorTimezone: visitorTimezone,
    businessTimezone: businessTimezone,
    availabilitySource: availabilitySource,
  };
}

function buildAppointmentDescription(fields) {
  return [
    fields.bookingRequestId ? 'Trellano Booking ID: ' + fields.bookingRequestId : null,
    fields.leadId ? 'Lead ID: ' + fields.leadId : null,
    fields.visitorName ? 'Visitor Name: ' + fields.visitorName : null,
    fields.email ? 'Email: ' + fields.email : null,
    fields.phone ? 'Phone: ' + fields.phone : null,
    fields.businessName ? 'Business Name: ' + fields.businessName : null,
    fields.website ? 'Website: ' + fields.website : null,
    fields.industry ? 'Industry: ' + fields.industry : null,
    fields.serviceInterestedIn ? 'Service Interested In: ' + fields.serviceInterestedIn : null,
    fields.existingSoftware ? 'Existing Software / CRM: ' + fields.existingSoftware : null,
    fields.requirements ? 'Business Problem / Requirements: ' + fields.requirements : null,
    fields.visitorTimezone ? 'Visitor Timezone: ' + fields.visitorTimezone : null,
    fields.source ? 'Source: ' + fields.source : null,
    fields.conversationSummary ? '\nConversation Summary:\n' + fields.conversationSummary : null,
  ]
    .filter(Boolean)
    .join('\n');
}

function parseFieldFromDescription(desc, label) {
  var regex = new RegExp('^' + label + ':\\s*(.+)$', 'im');
  var match = String(desc || '').match(regex);
  return match && match[1] ? String(match[1]).trim() : '';
}

function handleCreateAppointment(calendarId, sheetId, leadsTab, payload) {
  var lock = LockService.getScriptLock();
  var locked = false;

  try {
    locked = lock.tryLock(15000);
    if (!locked) {
      return {
        success: false,
        code: 'LOCK_TIMEOUT',
        error: 'Booking system is busy processing another reservation. Please try again.',
        retryable: true,
      };
    }

    var bookingRequestId = String(payload.bookingRequestId || '').trim();
    var leadId = String(payload.leadId || '').trim();
    var visitorName = String(payload.visitorName || '').trim();
    var email = String(payload.email || '').trim().toLowerCase();
    var phone = String(payload.phone || '').trim();
    var businessName = String(payload.businessName || '').trim();
    var website = String(payload.website || '').trim();
    var industry = String(payload.industry || '').trim();
    var serviceInterestedIn = String(payload.serviceInterestedIn || '').trim();
    var requirements = String(payload.requirements || '').trim();
    var existingSoftware = String(payload.existingSoftware || '').trim();
    var conversationSummary = String(payload.conversationSummary || '').trim();
    var source = String(payload.source || 'Trellano AI Assistant (Chat)').trim();
    var appointmentStartIso = String(payload.appointmentStartIso || '').trim();
    var visitorTimezone = String(payload.visitorTimezone || '').trim();
    var businessTimezone = resolveBusinessTimezone(calendarId, payload.businessTimezone);
    var durationMinutes = Number(payload.durationMinutes || 30);
    var minNoticeHours = Number(payload.minNoticeHours || 4);
    var maxHorizonDays = Number(payload.maxHorizonDays || 21);
    var bufferMinutes = Number(payload.bufferMinutes || 15);

    if (!bookingRequestId || !visitorName || !email || !businessName || !industry || !requirements || !appointmentStartIso || !visitorTimezone) {
      return {
        success: false,
        code: 'MISSING_REQUIRED_FIELDS',
        error: 'Visitor name, email, business name, industry, requirements, start time, timezone, and request ID are required.',
      };
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { success: false, code: 'INVALID_EMAIL', error: 'Invalid visitor email address.' };
    }

    if (!isValidIanaTimezone(visitorTimezone) || !isValidIanaTimezone(businessTimezone)) {
      return { success: false, code: 'INVALID_TIMEZONE', error: 'Invalid IANA timezone.' };
    }

    var startDate = new Date(appointmentStartIso);
    if (isNaN(startDate.getTime())) {
      return { success: false, code: 'INVALID_START_TIME', error: 'Invalid ISO 8601 appointment start timestamp.' };
    }

    var endDate = new Date(startDate.getTime() + durationMinutes * 60 * 1000);
    var nowMs = Date.now();
    if (startDate.getTime() <= nowMs) {
      return { success: false, code: 'PAST_APPOINTMENT', error: 'Cannot book a consultation in the past.' };
    }
    if (startDate.getTime() < nowMs + minNoticeHours * 3600 * 1000) {
      return {
        success: false,
        code: 'INSUFFICIENT_NOTICE',
        error: 'Consultations require at least ' + minNoticeHours + ' hours advance notice.',
      };
    }
    if (startDate.getTime() > nowMs + maxHorizonDays * 86400 * 1000) {
      return {
        success: false,
        code: 'BEYOND_HORIZON',
        error: 'Appointment exceeds maximum booking horizon.',
      };
    }

    // Validate against explicit weekly hours ONLY when not in calendar-driven mode
    if (!payload.calendarDrivenAvailability && payload.weeklyAvailability) {
      var dayKeys = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
      var bizDayIdx = Number(Utilities.formatDate(startDate, businessTimezone, 'u')) % 7;
      var dayCfg = payload.weeklyAvailability[dayKeys[bizDayIdx]];
      var bizStartHhMm = Utilities.formatDate(startDate, businessTimezone, 'HH:mm');
      var bizEndHhMm = Utilities.formatDate(endDate, businessTimezone, 'HH:mm');
      var bizDateStart = Utilities.formatDate(startDate, businessTimezone, 'yyyy-MM-dd');
      var bizDateEnd = Utilities.formatDate(endDate, businessTimezone, 'yyyy-MM-dd');

      if (
        !dayCfg ||
        !dayCfg.enabled ||
        bizDateStart !== bizDateEnd ||
        bizStartHhMm < dayCfg.start ||
        bizEndHhMm > dayCfg.end
      ) {
        return {
          success: false,
          code: 'OUTSIDE_BUSINESS_HOURS',
          error: 'Requested time falls outside Trellano configured business hours.',
        };
      }
    }

    // Check Calendar idempotency by bookingRequestId
    var existingEvent = findCalendarEventByBookingId(calendarId, bookingRequestId, startDate, endDate);
    var calendarEventId = existingEvent ? existingEvent.id : '';

    if (existingEvent && calendarEventId) {
      var existingRowIdx = findLeadRowByCalendarEventId(sheetId, leadsTab, calendarEventId);
      if (existingRowIdx > 0) {
        var existingLeadId = getLeadIdAtRow(sheetId, leadsTab, existingRowIdx) || leadId || generateLeadId();
        return {
          success: true,
          duplicate: true,
          bookingId: bookingRequestId,
          leadId: existingLeadId,
          calendarEventId: calendarEventId,
          appointmentStartUtc: startDate.toISOString(),
          appointmentEndUtc: endDate.toISOString(),
          visitorTimezone: visitorTimezone,
          sheetLogged: true,
        };
      }
    }

    if (!existingEvent) {
      // Recheck Calendar conflicts & optional explicit availability windows immediately under LockService
      var bufferMs = bufferMinutes * 60 * 1000;
      var windowStart = new Date(startDate.getTime() - bufferMs);
      var windowEnd = new Date(endDate.getTime() + bufferMs);
      var checkData;
      try {
        checkData = inspectCalendarAvailabilityAndBusy(calendarId, windowStart, windowEnd, '');
      } catch (calQueryErr) {
        return {
          success: false,
          code: 'CALENDAR_API_ERROR',
          error: 'Google Calendar availability check failed before booking.',
        };
      }

      if (checkData.busyWindows.length > 0) {
        return {
          success: false,
          code: 'SLOT_CONFLICT',
          error: 'This time slot was just reserved or conflicts with an existing calendar event. Please choose another slot.',
        };
      }

      var eventTitle = 'Trellano AI Consultation — ' + visitorName + ' (' + businessName + ')';
      var description = buildAppointmentDescription({
        bookingRequestId: bookingRequestId,
        leadId: leadId,
        visitorName: visitorName,
        email: email,
        phone: phone,
        businessName: businessName,
        website: website,
        industry: industry,
        serviceInterestedIn: serviceInterestedIn,
        existingSoftware: existingSoftware,
        requirements: requirements,
        visitorTimezone: visitorTimezone,
        source: source,
        conversationSummary: conversationSummary,
      });

      try {
        calendarEventId = insertCalendarConsultationEvent(
          calendarId,
          eventTitle,
          description,
          startDate,
          endDate,
          bookingRequestId,
          visitorTimezone,
          email
        );
      } catch (insertErr) {
        Logger.log('[ConciergeBooking] Calendar insertion error: ' + insertErr.toString());
        return {
          success: false,
          code: 'CALENDAR_INSERT_FAILED',
          error: 'Failed to create Google Calendar appointment.',
        };
      }
    }

    var appointmentDateLocal = Utilities.formatDate(startDate, visitorTimezone, 'yyyy-MM-dd');
    var appointmentTimeLocal =
      Utilities.formatDate(startDate, visitorTimezone, 'h:mm a') +
      ' - ' +
      Utilities.formatDate(endDate, visitorTimezone, 'h:mm a');

    var resolvedLeadId = leadId;
    var createdAtUtc = new Date().toISOString();
    try {
      var upsertRes = upsertLeadRow(sheetId, leadsTab, {
        leadId: leadId,
        createdAt: createdAtUtc,
        visitorName: visitorName,
        email: email,
        phone: phone,
        businessName: businessName,
        website: website,
        industry: industry,
        serviceInterestedIn: serviceInterestedIn,
        requirements: requirements,
        existingSoftware: existingSoftware,
        conversationSummary: conversationSummary,
        appointmentRequested: 'Yes',
        appointmentDate: appointmentDateLocal,
        appointmentTime: appointmentTimeLocal,
        visitorTimezone: visitorTimezone,
        calendarEventId: calendarEventId,
        bookingStatus: 'Confirmed',
        leadStatus: 'Consultation Booked',
        source: source,
      });
      resolvedLeadId = upsertRes.leadId;
    } catch (sheetErr) {
      Logger.log('[ConciergeBooking] Sheets logging error after Calendar creation: ' + sheetErr.toString());
      return {
        success: false,
        code: 'SHEETS_LOG_FAILED_RETRYABLE',
        retryable: true,
        error: 'Calendar event created, but spreadsheet logging failed. Retry with the same bookingRequestId.',
        bookingId: bookingRequestId,
        leadId: resolvedLeadId || undefined,
        calendarEventId: calendarEventId,
        appointmentStartUtc: startDate.toISOString(),
        appointmentEndUtc: endDate.toISOString(),
        visitorTimezone: visitorTimezone,
      };
    }

    return {
      success: true,
      duplicate: false,
      recoveredSheetLogging: Boolean(existingEvent),
      bookingId: bookingRequestId,
      leadId: resolvedLeadId,
      calendarEventId: calendarEventId,
      appointmentStartUtc: startDate.toISOString(),
      appointmentEndUtc: endDate.toISOString(),
      appointmentDate: appointmentDateLocal,
      appointmentTime: appointmentTimeLocal,
      visitorTimezone: visitorTimezone,
      businessTimezone: businessTimezone,
      sheetLogged: true,
      createdAtUtc: createdAtUtc,
    };
  } finally {
    if (locked) {
      lock.releaseLock();
    }
  }
}

/**
 * Looks up existing consultation appointments belonging strictly to `payload.email`
 * across Google Calendar + the Leads sheet.
 */
function handleLookupAppointments(calendarId, sheetId, leadsTab, payload) {
  var email = String(payload.email || '').trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return {
      success: false,
      code: 'INVALID_EMAIL',
      error: 'A valid visitor email address is required to look up appointments.',
    };
  }

  var targetBookingId = String(payload.bookingRequestId || '').trim();
  var targetEventId = String(payload.calendarEventId || '').trim();
  var includePast = Boolean(payload.includePast);
  var visitorTimezone = isValidIanaTimezone(payload.visitorTimezone)
    ? String(payload.visitorTimezone).trim()
    : resolveBusinessTimezone(calendarId, '');

  var nowMs = Date.now();
  var rangeStart = new Date(includePast ? nowMs - 30 * 86400 * 1000 : nowMs - 60 * 60 * 1000);
  var rangeEnd = new Date(nowMs + 120 * 86400 * 1000);

  // Check Leads sheet rows for this email to cross-reference calendarEventId & status
  var sheetRowsByEventId = {};
  var sheetRowsForEmail = [];
  try {
    var sheet = getOrCreateLeadsSheet(sheetId, leadsTab);
    if (sheet.getLastRow() > 1) {
      var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, LEADS_COLUMNS.length).getValues();
      for (var r = 0; r < rows.length; r++) {
        var rowEmail = String(rows[r][3] || '').trim().toLowerCase();
        if (rowEmail !== email) continue;
        var rowObj = {
          leadId: String(rows[r][0] || '').trim(),
          visitorName: String(rows[r][2] || '').trim(),
          email: rowEmail,
          businessName: String(rows[r][5] || '').trim(),
          industry: String(rows[r][7] || '').trim(),
          requirements: String(rows[r][9] || '').trim(),
          appointmentDate: String(rows[r][13] || '').trim(),
          appointmentTime: String(rows[r][14] || '').trim(),
          visitorTimezone: String(rows[r][15] || '').trim(),
          calendarEventId: String(rows[r][16] || '').trim(),
          bookingStatus: String(rows[r][17] || '').trim(),
          source: String(rows[r][19] || '').trim(),
        };
        sheetRowsForEmail.push(rowObj);
        if (rowObj.calendarEventId) {
          sheetRowsByEventId[rowObj.calendarEventId] = rowObj;
        }
      }
    }
  } catch (sheetReadErr) {
    Logger.log('[ConciergeBooking] Lookup sheet read warning: ' + sheetReadErr.toString());
  }

  var matches = [];
  var seenEventIds = {};

  var cal = getCalendarOrThrow(calendarId);
  var events = cal.getEvents(rangeStart, rangeEnd);
  for (var i = 0; i < events.length; i++) {
    var ev = events[i];
    var evId = String(ev.getId() || '');
    var desc = String(ev.getDescription ? ev.getDescription() : '');
    var descEmail = parseFieldFromDescription(desc, 'Email').toLowerCase();
    var descBookingId = parseFieldFromDescription(desc, 'Trellano Booking ID');
    var sheetMatch = sheetRowsByEventId[evId];

    // Strict ownership check: email in event description OR matching Leads row OR guest list must match caller email
    var emailMatches = descEmail === email || Boolean(sheetMatch);
    if (!emailMatches) {
      try {
        var guests = ev.getGuestList ? ev.getGuestList() : [];
        for (var g = 0; g < guests.length; g++) {
          if (String(guests[g].getEmail() || '').trim().toLowerCase() === email) {
            emailMatches = true;
            break;
          }
        }
      } catch (guestErr) {}
    }

    if (!emailMatches) continue;
    if (targetEventId && evId !== targetEventId && evId.indexOf(targetEventId) === -1) continue;
    if (targetBookingId && descBookingId !== targetBookingId) continue;

    var startDt = ev.getStartTime();
    var endDt = ev.getEndTime();
    var tz = (sheetMatch && isValidIanaTimezone(sheetMatch.visitorTimezone) ? sheetMatch.visitorTimezone : '') || visitorTimezone;

    seenEventIds[evId] = true;
    matches.push({
      bookingId: descBookingId || (sheetMatch ? sheetMatch.leadId : ''),
      leadId: parseFieldFromDescription(desc, 'Lead ID') || (sheetMatch ? sheetMatch.leadId : ''),
      calendarEventId: evId,
      title: String(ev.getTitle() || ''),
      visitorName: parseFieldFromDescription(desc, 'Visitor Name') || (sheetMatch ? sheetMatch.visitorName : ''),
      email: email,
      businessName: parseFieldFromDescription(desc, 'Business Name') || (sheetMatch ? sheetMatch.businessName : ''),
      industry: parseFieldFromDescription(desc, 'Industry') || (sheetMatch ? sheetMatch.industry : ''),
      requirements: parseFieldFromDescription(desc, 'Business Problem / Requirements') || (sheetMatch ? sheetMatch.requirements : ''),
      appointmentStartUtc: startDt.toISOString(),
      appointmentEndUtc: endDt.toISOString(),
      appointmentDate: Utilities.formatDate(startDt, tz, 'yyyy-MM-dd'),
      appointmentTime:
        Utilities.formatDate(startDt, tz, 'h:mm a') + ' - ' + Utilities.formatDate(endDt, tz, 'h:mm a'),
      visitorTimezone: tz,
      bookingStatus: (sheetMatch && sheetMatch.bookingStatus) || 'Confirmed',
      source: parseFieldFromDescription(desc, 'Source') || (sheetMatch ? sheetMatch.source : 'Google Calendar'),
    });
  }

  // Include sheet-only cancelled/past records if requested and not already listed
  for (var s = 0; s < sheetRowsForEmail.length; s++) {
    var sr = sheetRowsForEmail[s];
    if (!sr.calendarEventId || seenEventIds[sr.calendarEventId]) continue;
    if (targetEventId && sr.calendarEventId !== targetEventId) continue;
    if (!includePast && sr.bookingStatus === 'Cancelled') continue;
    matches.push({
      leadId: sr.leadId,
      calendarEventId: sr.calendarEventId,
      visitorName: sr.visitorName,
      email: sr.email,
      businessName: sr.businessName,
      industry: sr.industry,
      requirements: sr.requirements,
      appointmentDate: sr.appointmentDate,
      appointmentTime: sr.appointmentTime,
      visitorTimezone: sr.visitorTimezone || visitorTimezone,
      bookingStatus: sr.bookingStatus || 'Confirmed',
      source: sr.source || 'Leads Sheet',
    });
  }

  matches.sort(function (a, b) {
    return String(a.appointmentStartUtc || a.appointmentDate || '').localeCompare(
      String(b.appointmentStartUtc || b.appointmentDate || '')
    );
  });

  return {
    success: true,
    appointments: matches,
    count: matches.length,
    visitorTimezone: visitorTimezone,
  };
}

/**
 * Reschedules, updates details on, or cancels an existing Google Calendar appointment
 * verified to belong to `payload.email`, updating the Leads sheet live under LockService.
 */
function handleUpdateAppointment(calendarId, sheetId, leadsTab, payload) {
  var lock = LockService.getScriptLock();
  var locked = false;

  try {
    locked = lock.tryLock(15000);
    if (!locked) {
      return {
        success: false,
        code: 'LOCK_TIMEOUT',
        error: 'Booking system is busy processing another update. Please try again.',
        retryable: true,
      };
    }

    var email = String(payload.email || '').trim().toLowerCase();
    var targetEventId = String(payload.calendarEventId || '').trim();
    var targetBookingId = String(payload.bookingRequestId || '').trim();
    var leadId = String(payload.leadId || '').trim();
    var cancel = Boolean(payload.cancel);
    var newStartIso = String(payload.newAppointmentStartIso || '').trim();
    var visitorTimezone = isValidIanaTimezone(payload.visitorTimezone)
      ? String(payload.visitorTimezone).trim()
      : resolveBusinessTimezone(calendarId, payload.businessTimezone);
    var businessTimezone = resolveBusinessTimezone(calendarId, payload.businessTimezone);
    var durationMinutes = Number(payload.durationMinutes || 30);
    var minNoticeHours = Number(payload.minNoticeHours || 4);
    var maxHorizonDays = Number(payload.maxHorizonDays || 21);
    var bufferMinutes = Number(payload.bufferMinutes || 15);

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { success: false, code: 'INVALID_EMAIL', error: 'A valid visitor email address is required.' };
    }
    if (!targetEventId && !targetBookingId) {
      return {
        success: false,
        code: 'MISSING_APPOINTMENT_IDENTIFIER',
        error: 'Either calendarEventId or bookingRequestId is required to update an appointment.',
      };
    }

    var cal = getCalendarOrThrow(calendarId);
    var targetEvent = null;

    if (targetEventId) {
      try {
        targetEvent = cal.getEventById(targetEventId);
      } catch (e) {
        targetEvent = null;
      }
    }

    if (!targetEvent) {
      var searchStart = new Date(Date.now() - 30 * 86400 * 1000);
      var searchEnd = new Date(Date.now() + 180 * 86400 * 1000);
      var candidates = cal.getEvents(searchStart, searchEnd);
      for (var i = 0; i < candidates.length; i++) {
        var cand = candidates[i];
        var candId = String(cand.getId() || '');
        var candDesc = String(cand.getDescription ? cand.getDescription() : '');
        if (targetEventId && (candId === targetEventId || candId.indexOf(targetEventId) !== -1)) {
          targetEvent = cand;
          break;
        }
        if (targetBookingId && candDesc.indexOf('Trellano Booking ID: ' + targetBookingId) !== -1) {
          targetEvent = cand;
          break;
        }
      }
    }

    if (!targetEvent) {
      return {
        success: false,
        code: 'APPOINTMENT_NOT_FOUND',
        error: 'No matching Google Calendar appointment was found.',
      };
    }

    var resolvedEventId = String(targetEvent.getId() || '');
    var existingDesc = String(targetEvent.getDescription ? targetEvent.getDescription() : '');
    var ownerEmail = parseFieldFromDescription(existingDesc, 'Email').toLowerCase();
    var sheetRowIdx = findLeadRowByCalendarEventId(sheetId, leadsTab, resolvedEventId);
    var sheetOwnerEmail = '';
    if (sheetRowIdx > 1) {
      try {
        var s = getOrCreateLeadsSheet(sheetId, leadsTab);
        sheetOwnerEmail = String(s.getRange(sheetRowIdx, 4).getValue() || '').trim().toLowerCase();
      } catch (e) {}
    }

    // Strict ownership verification
    var ownershipVerified = ownerEmail === email || sheetOwnerEmail === email;
    if (!ownershipVerified) {
      try {
        var guests = targetEvent.getGuestList ? targetEvent.getGuestList() : [];
        for (var g = 0; g < guests.length; g++) {
          if (String(guests[g].getEmail() || '').trim().toLowerCase() === email) {
            ownershipVerified = true;
            break;
          }
        }
      } catch (gErr) {}
    }

    if (!ownershipVerified) {
      return {
        success: false,
        code: 'APPOINTMENT_OWNERSHIP_MISMATCH',
        error: 'The supplied email does not match the owner of this appointment.',
      };
    }

    var existingBookingId = parseFieldFromDescription(existingDesc, 'Trellano Booking ID') || targetBookingId;
    var existingLeadId = parseFieldFromDescription(existingDesc, 'Lead ID') || leadId;
    var mergedVisitorName = pickNonEmpty(payload.visitorName, parseFieldFromDescription(existingDesc, 'Visitor Name'));
    var mergedPhone = pickNonEmpty(payload.phone, parseFieldFromDescription(existingDesc, 'Phone'));
    var mergedBusinessName = pickNonEmpty(payload.businessName, parseFieldFromDescription(existingDesc, 'Business Name'));
    var mergedWebsite = pickNonEmpty(payload.website, parseFieldFromDescription(existingDesc, 'Website'));
    var mergedIndustry = pickNonEmpty(payload.industry, parseFieldFromDescription(existingDesc, 'Industry'));
    var mergedRequirements = pickNonEmpty(
      payload.requirements,
      parseFieldFromDescription(existingDesc, 'Business Problem / Requirements')
    );

    if (cancel) {
      targetEvent.deleteEvent();
      var cancelUpsert = upsertLeadRow(sheetId, leadsTab, {
        leadId: existingLeadId,
        visitorName: mergedVisitorName,
        email: email,
        phone: mergedPhone,
        businessName: mergedBusinessName,
        website: mergedWebsite,
        industry: mergedIndustry,
        requirements: mergedRequirements,
        conversationSummary: payload.reason
          ? 'Cancelled: ' + payload.reason
          : payload.conversationSummary,
        calendarEventId: resolvedEventId,
        bookingStatus: 'Cancelled',
        leadStatus: 'Cancelled',
      });

      return {
        success: true,
        action: 'cancelled',
        bookingId: existingBookingId,
        leadId: cancelUpsert.leadId,
        calendarEventId: resolvedEventId,
        visitorName: mergedVisitorName,
        businessName: mergedBusinessName,
        bookingStatus: 'Cancelled',
        sheetLogged: true,
      };
    }

    var finalStart = targetEvent.getStartTime();
    var finalEnd = targetEvent.getEndTime();
    var actionType = 'updated';

    if (newStartIso) {
      var parsedStart = new Date(newStartIso);
      if (isNaN(parsedStart.getTime())) {
        return { success: false, code: 'INVALID_START_TIME', error: 'Invalid ISO 8601 new start timestamp.' };
      }
      var parsedEnd = new Date(parsedStart.getTime() + durationMinutes * 60 * 1000);
      var nowMs = Date.now();
      if (parsedStart.getTime() <= nowMs) {
        return { success: false, code: 'PAST_APPOINTMENT', error: 'Cannot reschedule into the past.' };
      }
      if (parsedStart.getTime() < nowMs + minNoticeHours * 3600 * 1000) {
        return {
          success: false,
          code: 'INSUFFICIENT_NOTICE',
          error: 'Rescheduling requires at least ' + minNoticeHours + ' hours advance notice.',
        };
      }
      if (parsedStart.getTime() > nowMs + maxHorizonDays * 86400 * 1000) {
        return { success: false, code: 'BEYOND_HORIZON', error: 'Selected time exceeds booking horizon.' };
      }

      // Check calendar conflicts excluding this event itself
      var bufferMs = bufferMinutes * 60 * 1000;
      var conflictCheck = inspectCalendarAvailabilityAndBusy(
        calendarId,
        new Date(parsedStart.getTime() - bufferMs),
        new Date(parsedEnd.getTime() + bufferMs),
        resolvedEventId
      );
      if (conflictCheck.busyWindows.length > 0) {
        return {
          success: false,
          code: 'SLOT_CONFLICT',
          error: 'The requested new time slot conflicts with another event on the calendar.',
        };
      }

      targetEvent.setTime(parsedStart, parsedEnd);
      finalStart = parsedStart;
      finalEnd = parsedEnd;
      actionType = 'rescheduled';
    }

    if (mergedVisitorName && mergedBusinessName) {
      targetEvent.setTitle('Trellano AI Consultation — ' + mergedVisitorName + ' (' + mergedBusinessName + ')');
    }

    var updatedDesc = buildAppointmentDescription({
      bookingRequestId: existingBookingId,
      leadId: existingLeadId,
      visitorName: mergedVisitorName,
      email: email,
      phone: mergedPhone,
      businessName: mergedBusinessName,
      website: mergedWebsite,
      industry: mergedIndustry,
      serviceInterestedIn: parseFieldFromDescription(existingDesc, 'Service Interested In'),
      existingSoftware: parseFieldFromDescription(existingDesc, 'Existing Software / CRM'),
      requirements: mergedRequirements,
      visitorTimezone: visitorTimezone,
      source: parseFieldFromDescription(existingDesc, 'Source') || 'Trellano AI Assistant (Chat)',
      conversationSummary: payload.conversationSummary || payload.reason || '',
    });
    targetEvent.setDescription(updatedDesc);

    var appointmentDateLocal = Utilities.formatDate(finalStart, visitorTimezone, 'yyyy-MM-dd');
    var appointmentTimeLocal =
      Utilities.formatDate(finalStart, visitorTimezone, 'h:mm a') +
      ' - ' +
      Utilities.formatDate(finalEnd, visitorTimezone, 'h:mm a');

    var upsertRes = upsertLeadRow(sheetId, leadsTab, {
      leadId: existingLeadId,
      visitorName: mergedVisitorName,
      email: email,
      phone: mergedPhone,
      businessName: mergedBusinessName,
      website: mergedWebsite,
      industry: mergedIndustry,
      requirements: mergedRequirements,
      conversationSummary: payload.conversationSummary || payload.reason || '',
      appointmentRequested: 'Yes',
      appointmentDate: appointmentDateLocal,
      appointmentTime: appointmentTimeLocal,
      visitorTimezone: visitorTimezone,
      calendarEventId: resolvedEventId,
      bookingStatus: actionType === 'rescheduled' ? 'Rescheduled' : 'Confirmed',
      leadStatus: actionType === 'rescheduled' ? 'Consultation Rescheduled' : 'Consultation Booked',
    });

    return {
      success: true,
      action: actionType,
      bookingId: existingBookingId,
      leadId: upsertRes.leadId,
      calendarEventId: resolvedEventId,
      visitorName: mergedVisitorName,
      businessName: mergedBusinessName,
      appointmentStartUtc: finalStart.toISOString(),
      appointmentEndUtc: finalEnd.toISOString(),
      appointmentDate: appointmentDateLocal,
      appointmentTime: appointmentTimeLocal,
      visitorTimezone: visitorTimezone,
      businessTimezone: businessTimezone,
      bookingStatus: actionType === 'rescheduled' ? 'Rescheduled' : 'Confirmed',
      sheetLogged: true,
    };
  } finally {
    if (locked) {
      lock.releaseLock();
    }
  }
}

/**
 * Inserts a consultation event on Google Calendar.
 * IMPORTANT: Intentionally omits email attendees/guests and disables email invitations
 * (`sendUpdates: 'none'`, `sendInvites: false`).
 */
function insertCalendarConsultationEvent(
  calendarId,
  title,
  description,
  startDate,
  endDate,
  bookingRequestId,
  visitorTimezone,
  visitorEmail
) {
  if (typeof Calendar !== 'undefined' && Calendar.Events && typeof Calendar.Events.insert === 'function') {
    var created = Calendar.Events.insert(
      {
        summary: title,
        description: description,
        start: { dateTime: startDate.toISOString(), timeZone: visitorTimezone },
        end: { dateTime: endDate.toISOString(), timeZone: visitorTimezone },
        extendedProperties: {
          private: {
            trellanoBookingId: bookingRequestId,
            visitorTimezone: visitorTimezone,
            visitorEmail: String(visitorEmail || '').toLowerCase(),
          },
        },
      },
      calendarId,
      { sendUpdates: 'none' }
    );
    return created.id;
  }

  var cal = getCalendarOrThrow(calendarId);
  var event = cal.createEvent(title, startDate, endDate, {
    description: description,
    sendInvites: false,
  });
  event.setTag('trellanoBookingId', bookingRequestId);
  if (visitorEmail) {
    event.setTag('visitorEmail', String(visitorEmail).toLowerCase());
  }
  return event.getId();
}

function findCalendarEventByBookingId(calendarId, bookingRequestId, startDate, endDate) {
  var searchStart = new Date(startDate.getTime() - 60 * 60 * 1000);
  var searchEnd = new Date(endDate.getTime() + 60 * 60 * 1000);

  try {
    if (typeof Calendar !== 'undefined' && Calendar.Events && typeof Calendar.Events.list === 'function') {
      var listRes = Calendar.Events.list(calendarId, {
        timeMin: searchStart.toISOString(),
        timeMax: searchEnd.toISOString(),
        privateExtendedProperty: 'trellanoBookingId=' + bookingRequestId,
        singleEvents: true,
      });
      if (listRes.items && listRes.items.length > 0) {
        return { id: listRes.items[0].id };
      }
    }
  } catch (e) {
    Logger.log('[ConciergeBooking] ExtendedProperty search fallback: ' + e.toString());
  }

  var cal = getCalendarOrThrow(calendarId);
  var events = cal.getEvents(searchStart, searchEnd);
  for (var i = 0; i < events.length; i++) {
    var ev = events[i];
    if (ev.getTag && ev.getTag('trellanoBookingId') === bookingRequestId) {
      return { id: ev.getId() };
    }
    var desc = ev.getDescription ? ev.getDescription() : '';
    if (desc && desc.indexOf('Trellano Booking ID: ' + bookingRequestId) !== -1) {
      return { id: ev.getId() };
    }
  }
  return null;
}

function generateLeadId() {
  return 'LEAD-' + Date.now().toString(36).toUpperCase() + '-' + Math.floor(1000 + Math.random() * 9000);
}

function getOrCreateLeadsSheet(sheetId, leadsTab) {
  var ss = SpreadsheetApp.openById(sheetId);
  var sheet = ss.getSheetByName(leadsTab);
  if (!sheet) {
    sheet = ss.insertSheet(leadsTab);
  }
  ensureSheetHeaders(sheet, LEADS_COLUMNS);
  return sheet;
}

function ensureSheetHeaders(sheet, columns) {
  if (sheet.getLastRow() === 0 || sheet.getLastColumn() === 0) {
    sheet.appendRow(columns);
    var headerRange = sheet.getRange(1, 1, 1, columns.length);
    headerRange.setFontWeight('bold');
    headerRange.setBackground('#F3EEFF');
    headerRange.setFontColor('#171322');
    sheet.setFrozenRows(1);
  }
}

function findLeadRowByCalendarEventId(sheetId, tabName, calendarEventId) {
  try {
    if (!calendarEventId) return -1;
    var ss = SpreadsheetApp.openById(sheetId);
    var sheet = ss.getSheetByName(tabName);
    if (!sheet || sheet.getLastRow() <= 1) return -1;
    // Column 17 is "Calendar Event ID" (1-indexed)
    var vals = sheet.getRange(2, 17, sheet.getLastRow() - 1, 1).getValues();
    for (var i = vals.length - 1; i >= 0; i--) {
      if (String(vals[i][0] || '').trim() === calendarEventId) {
        return i + 2;
      }
    }
    return -1;
  } catch (e) {
    return -1;
  }
}

function getLeadIdAtRow(sheetId, tabName, rowIndex) {
  try {
    var ss = SpreadsheetApp.openById(sheetId);
    var sheet = ss.getSheetByName(tabName);
    if (!sheet || rowIndex < 2) return '';
    return String(sheet.getRange(rowIndex, 1).getValue() || '').trim();
  } catch (e) {
    return '';
  }
}

/**
 * Finds an existing row in the "Leads" tab by Lead ID first, or most recent matching Email.
 * Returns 1-indexed sheet row number or -1 if not found.
 */
function findExistingLeadRowIndex(sheet, leadId, email) {
  if (sheet.getLastRow() <= 1) return -1;
  var numRows = sheet.getLastRow() - 1;
  // Columns 1..4 contain Lead ID (col 1) and Email (col 4)
  var data = sheet.getRange(2, 1, numRows, 4).getValues();
  var cleanLeadId = String(leadId || '').trim();
  var cleanEmail = String(email || '').trim().toLowerCase();

  if (cleanLeadId) {
    for (var i = data.length - 1; i >= 0; i--) {
      if (String(data[i][0] || '').trim() === cleanLeadId) {
        return i + 2;
      }
    }
  }

  if (cleanEmail) {
    for (var j = data.length - 1; j >= 0; j--) {
      if (String(data[j][3] || '').trim().toLowerCase() === cleanEmail) {
        return j + 2;
      }
    }
  }

  return -1;
}

function pickNonEmpty(nextVal, existingVal) {
  var nextStr = String(nextVal === undefined || nextVal === null ? '' : nextVal).trim();
  if (nextStr) return nextStr;
  return String(existingVal === undefined || existingVal === null ? '' : existingVal).trim();
}

/**
 * Inserts 1 new row or updates an existing row in place across the exact 20 Leads columns.
 * Never overwrites existing populated values with blanks.
 */
function upsertLeadRow(sheetId, leadsTab, record) {
  var sheet = getOrCreateLeadsSheet(sheetId, leadsTab);
  var existingRowIdx = findExistingLeadRowIndex(sheet, record.leadId, record.email);

  if (existingRowIdx > 0) {
    var existing = sheet.getRange(existingRowIdx, 1, 1, LEADS_COLUMNS.length).getValues()[0];
    var resolvedId = String(existing[0] || record.leadId || generateLeadId()).trim();
    var mergedRow = [
      resolvedId,
      String(existing[1] || record.createdAt || new Date().toISOString()),
      pickNonEmpty(record.visitorName, existing[2]),
      pickNonEmpty(record.email, existing[3]),
      pickNonEmpty(record.phone, existing[4]),
      pickNonEmpty(record.businessName, existing[5]),
      pickNonEmpty(record.website, existing[6]),
      pickNonEmpty(record.industry, existing[7]),
      pickNonEmpty(record.serviceInterestedIn, existing[8]),
      pickNonEmpty(record.requirements, existing[9]),
      pickNonEmpty(record.existingSoftware, existing[10]),
      pickNonEmpty(record.conversationSummary, existing[11]),
      pickNonEmpty(record.appointmentRequested, existing[12] || 'No'),
      pickNonEmpty(record.appointmentDate, existing[13]),
      pickNonEmpty(record.appointmentTime, existing[14]),
      pickNonEmpty(record.visitorTimezone, existing[15]),
      pickNonEmpty(record.calendarEventId, existing[16]),
      pickNonEmpty(record.bookingStatus, existing[17] || 'Not Booked'),
      pickNonEmpty(record.leadStatus, existing[18] || 'New'),
      pickNonEmpty(record.source, existing[19] || 'Trellano AI Assistant (Chat)'),
    ];
    sheet.getRange(existingRowIdx, 1, 1, LEADS_COLUMNS.length).setValues([mergedRow]);
    return { leadId: resolvedId, updated: true, rowIndex: existingRowIdx };
  }

  var newLeadId = String(record.leadId || generateLeadId()).trim();
  var newRow = [
    newLeadId,
    String(record.createdAt || new Date().toISOString()),
    String(record.visitorName || '').trim(),
    String(record.email || '').trim().toLowerCase(),
    String(record.phone || '').trim(),
    String(record.businessName || '').trim(),
    String(record.website || '').trim(),
    String(record.industry || '').trim(),
    String(record.serviceInterestedIn || '').trim(),
    String(record.requirements || '').trim(),
    String(record.existingSoftware || '').trim(),
    String(record.conversationSummary || '').trim(),
    String(record.appointmentRequested || 'No').trim(),
    String(record.appointmentDate || '').trim(),
    String(record.appointmentTime || '').trim(),
    String(record.visitorTimezone || '').trim(),
    String(record.calendarEventId || '').trim(),
    String(record.bookingStatus || 'Not Booked').trim(),
    String(record.leadStatus || 'New').trim(),
    String(record.source || 'Trellano AI Assistant (Chat)').trim(),
  ];

  sheet.appendRow(newRow);
  return { leadId: newLeadId, updated: false, rowIndex: sheet.getLastRow() };
}

function handleSaveLead(sheetId, leadsTab, payload) {
  var lock = LockService.getScriptLock();
  var locked = false;
  try {
    locked = lock.tryLock(10000);
    if (!locked) {
      return { success: false, code: 'LOCK_TIMEOUT', error: 'Lead sheet is busy. Please retry.', retryable: true };
    }

    var visitorName = String(payload.visitorName || '').trim();
    var email = String(payload.email || '').trim().toLowerCase();
    if (!visitorName || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return {
        success: false,
        code: 'MISSING_CONTACT_DETAILS',
        error: 'Visitor name and valid email are required before saving a lead row.',
      };
    }

    var res = upsertLeadRow(sheetId, leadsTab, {
      leadId: String(payload.leadId || '').trim(),
      createdAt: new Date().toISOString(),
      visitorName: visitorName,
      email: email,
      phone: payload.phone,
      businessName: payload.businessName,
      website: payload.website,
      industry: payload.industry,
      serviceInterestedIn: payload.serviceInterestedIn,
      requirements: payload.requirements,
      existingSoftware: payload.existingSoftware,
      conversationSummary: payload.conversationSummary,
      appointmentRequested: payload.appointmentRequested || 'No',
      appointmentDate: payload.appointmentDate || '',
      appointmentTime: payload.appointmentTime || '',
      visitorTimezone: payload.visitorTimezone || '',
      calendarEventId: payload.calendarEventId || '',
      bookingStatus: payload.bookingStatus || 'Not Booked',
      leadStatus: payload.leadStatus || 'New',
      source: payload.source || 'Trellano AI Assistant (Chat)',
    });

    return {
      success: true,
      leadId: res.leadId,
      updated: res.updated,
    };
  } finally {
    if (locked) {
      lock.releaseLock();
    }
  }
}

function handleUpdateLead(sheetId, leadsTab, payload) {
  var lock = LockService.getScriptLock();
  var locked = false;
  try {
    locked = lock.tryLock(10000);
    if (!locked) {
      return { success: false, code: 'LOCK_TIMEOUT', error: 'Lead sheet is busy. Please retry.', retryable: true };
    }

    var leadId = String(payload.leadId || '').trim();
    var email = String(payload.email || '').trim().toLowerCase();
    if (!leadId && !email) {
      return {
        success: false,
        code: 'MISSING_LEAD_IDENTIFIER',
        error: 'Either leadId or email is required to update an existing lead record.',
      };
    }

    var sheet = getOrCreateLeadsSheet(sheetId, leadsTab);
    var existingRowIdx = findExistingLeadRowIndex(sheet, leadId, email);
    if (existingRowIdx < 2) {
      // If updating by valid email + name before initial save, upsert cleanly instead of failing
      var visitorName = String(payload.visitorName || '').trim();
      if (visitorName && email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        var created = upsertLeadRow(sheetId, leadsTab, {
          leadId: leadId,
          createdAt: new Date().toISOString(),
          visitorName: visitorName,
          email: email,
          phone: payload.phone,
          businessName: payload.businessName,
          website: payload.website,
          industry: payload.industry,
          serviceInterestedIn: payload.serviceInterestedIn,
          requirements: payload.requirements,
          existingSoftware: payload.existingSoftware,
          conversationSummary: payload.conversationSummary,
          appointmentRequested: payload.appointmentRequested || 'No',
          appointmentDate: payload.appointmentDate || '',
          appointmentTime: payload.appointmentTime || '',
          visitorTimezone: payload.visitorTimezone || '',
          calendarEventId: payload.calendarEventId || '',
          bookingStatus: payload.bookingStatus || 'Not Booked',
          leadStatus: payload.leadStatus || 'New',
          source: payload.source || 'Trellano AI Assistant (Chat)',
        });
        return {
          success: true,
          leadId: created.leadId,
          updated: true,
        };
      }
      return {
        success: false,
        code: 'LEAD_NOT_FOUND',
        error: 'No existing lead record matched the supplied leadId or email.',
      };
    }

    var res = upsertLeadRow(sheetId, leadsTab, {
      leadId: leadId,
      visitorName: payload.visitorName,
      email: email,
      phone: payload.phone,
      businessName: payload.businessName,
      website: payload.website,
      industry: payload.industry,
      serviceInterestedIn: payload.serviceInterestedIn,
      requirements: payload.requirements,
      existingSoftware: payload.existingSoftware,
      conversationSummary: payload.conversationSummary,
      appointmentRequested: payload.appointmentRequested,
      appointmentDate: payload.appointmentDate,
      appointmentTime: payload.appointmentTime,
      visitorTimezone: payload.visitorTimezone,
      calendarEventId: payload.calendarEventId,
      bookingStatus: payload.bookingStatus,
      leadStatus: payload.leadStatus,
      source: payload.source,
    });

    return {
      success: true,
      leadId: res.leadId,
      updated: true,
    };
  } finally {
    if (locked) {
      lock.releaseLock();
    }
  }
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
