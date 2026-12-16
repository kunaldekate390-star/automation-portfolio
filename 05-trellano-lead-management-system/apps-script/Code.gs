/**
 * ============================================================================
 * TRELLANO AI SOLUTIONS — Google Sheets Lead Capture & Booking Sync Backend
 * ============================================================================
 *
 * Target Sheet Name: Trellano Lead Management
 * Target Sheet Tab:  Leads
 *
 * SCRIPT PROPERTIES REQUIRED:
 * - SPREADSHEET_ID: The ID extracted from your Google Sheets URL
 *                   (e.g., https://docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/edit)
 * - SHEET_TAB_NAME: The sheet tab name (defaults to "Leads" if omitted)
 * - SHARED_SECRET:  A secret authentication token shared between your website backend
 *                   and this script to reject unauthorized public POST requests.
 *
 * SUPPORTED OPERATIONS:
 * - Create / Append: Website Enquiry, Pilot Application, Discovery Call Booking
 * - Upsert / Update in place (`action: "upsert"` or matching `lead_id` / `booking_event_id`
 *   / `previous_booking_event_id`): Enriches client-sync bookings with Google Calendar
 *   attendee details and updates existing rows on booking reschedules or cancellations
 *   without creating duplicate rows.
 *
 * 18 Standard Lead Columns:
 * 1.  lead_id
 * 2.  created_at
 * 3.  lead_type
 * 4.  full_name
 * 5.  email
 * 6.  phone
 * 7.  company_name
 * 8.  company_website
 * 9.  service_interest
 * 10. message
 * 11. booking_event_id
 * 12. booking_date
 * 13. booking_time
 * 14. booking_timezone
 * 15. lead_source
 * 16. booking_status
 * 17. email_status
 * 18. follow_up_status
 */

const EXPECTED_COLUMNS = [
  'lead_id',
  'created_at',
  'lead_type',
  'full_name',
  'email',
  'phone',
  'company_name',
  'company_website',
  'service_interest',
  'message',
  'booking_event_id',
  'booking_date',
  'booking_time',
  'booking_timezone',
  'lead_source',
  'booking_status',
  'email_status',
  'follow_up_status',
];

/**
 * Handles incoming POST requests from the Trellano website backend.
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  var lockAcquired = false;

  try {
    // Acquire lock with a 15-second timeout to prevent race conditions during concurrent updates
    lockAcquired = lock.tryLock(15000);
    if (!lockAcquired) {
      return createJsonResponse({
        success: false,
        error: 'System is currently processing another request. Please try again in a moment.',
        code: 'LOCK_TIMEOUT'
      }, 429);
    }

    // 1. Verify incoming payload
    if (!e || !e.postData || !e.postData.contents) {
      return createJsonResponse({
        success: false,
        error: 'Missing request body',
        code: 'EMPTY_PAYLOAD'
      }, 400);
    }

    var payload;
    try {
      payload = JSON.parse(e.postData.contents);
    } catch (parseErr) {
      return createJsonResponse({
        success: false,
        error: 'Malformed JSON payload',
        code: 'INVALID_JSON'
      }, 400);
    }

    // 2. Authenticate using configurable shared secret (never accept unverified requests)
    var scriptProps = PropertiesService.getScriptProperties();
    var configuredSecret = scriptProps.getProperty('SHARED_SECRET');

    if (!configuredSecret || configuredSecret.trim().length === 0) {
      Logger.log('[Security Error] SHARED_SECRET script property is not configured.');
      return createJsonResponse({
        success: false,
        error: 'Server configuration error: SHARED_SECRET is not configured in Script Properties.',
        code: 'MISSING_SHARED_SECRET'
      }, 500);
    }

    var incomingSecret = payload.secret ||
                         (e.parameter && e.parameter.secret) ||
                         '';

    if (incomingSecret !== configuredSecret.trim()) {
      Logger.log('[Security] Unauthorized access attempt rejected.');
      return createJsonResponse({
        success: false,
        error: 'Unauthorized. Shared secret mismatch.',
        code: 'UNAUTHORIZED'
      }, 401);
    }

    // 3. Connect to Google Sheet
    var spreadsheetId = scriptProps.getProperty('SPREADSHEET_ID');
    var tabName = scriptProps.getProperty('SHEET_TAB_NAME') || 'Leads';

    if (!spreadsheetId) {
      Logger.log('[Config Error] SPREADSHEET_ID script property is not set.');
      return createJsonResponse({
        success: false,
        error: 'Server configuration error: SPREADSHEET_ID is not configured.',
        code: 'MISSING_SPREADSHEET_ID'
      }, 500);
    }

    var ss;
    try {
      ss = SpreadsheetApp.openById(spreadsheetId.trim());
    } catch (ssErr) {
      Logger.log('[Error] Failed to open spreadsheet with ID: ' + spreadsheetId + ' - ' + ssErr.toString());
      return createJsonResponse({
        success: false,
        error: 'Unable to access target Google Spreadsheet. Verify ID and script permissions.',
        code: 'SPREADSHEET_ACCESS_ERROR'
      }, 500);
    }

    var sheet = ss.getSheetByName(tabName.trim());
    if (!sheet) {
      sheet = ss.insertSheet(tabName.trim());
      Logger.log('[Setup] Created new tab named: ' + tabName);
    }

    // 4. Ensure headers exist if sheet is blank
    ensureHeaders(sheet);

    // 5. Extract action and core fields
    var action = (payload.action || 'create').toString().toLowerCase();
    var leadType = (payload.lead_type || 'Website Enquiry').toString().trim();
    var fullName = (payload.full_name || payload.name || '').toString().trim();
    var email = (payload.email || '').toString().trim().toLowerCase();
    var phone = (payload.phone || '').toString().trim();
    var bookingEventId = (payload.booking_event_id || '').toString().trim();
    var previousBookingEventId = (payload.previous_booking_event_id || '').toString().trim();
    var leadId = (payload.lead_id || '').toString().trim() || generateUniqueLeadId(leadType);
    var createdAt = (payload.created_at || '').toString().trim() || new Date().toISOString();

    var isDiscoveryBooking = leadType === 'Discovery Call Booking' || bookingEventId.length > 0;

    // 6. Check if a matching row already exists for Upsert / Enrichment / Reschedule / Cancellation
    var existingMatch = findMatchingRow(
      sheet,
      leadId,
      bookingEventId,
      previousBookingEventId,
      email,
      isDiscoveryBooking,
      action === 'upsert'
    );

    if (existingMatch.found) {
      // If this is a plain create request (not an upsert/status update) and nothing meaningful changed,
      // return idempotent duplicate response without overwriting or duplicating.
      if (action !== 'upsert' && !shouldEnrichExistingRow(existingMatch.rowValues, payload)) {
        Logger.log('[Deduplication] Existing row found at row ' + existingMatch.rowIndex + ' for Lead ID: ' + leadId);
        return createJsonResponse({
          success: true,
          duplicate: true,
          updated: false,
          rowIndex: existingMatch.rowIndex,
          leadId: existingMatch.rowValues[0] || leadId,
          message: 'Lead record already exists. No duplicate row created.'
        }, 200);
      }

      // Perform in-place Upsert (Booking enrichment, Reschedule, Cancellation, or Email status update)
      var updatedRow = mergeRowValues(existingMatch.rowValues, payload, leadId, createdAt);
      sheet.getRange(existingMatch.rowIndex, 1, 1, EXPECTED_COLUMNS.length).setValues([updatedRow]);
      Logger.log('[Upsert] Updated row ' + existingMatch.rowIndex + ' in place for Lead ID: ' + updatedRow[0] + ' (Status: ' + updatedRow[15] + ')');

      return createJsonResponse({
        success: true,
        duplicate: false,
        updated: true,
        rowIndex: existingMatch.rowIndex,
        leadId: updatedRow[0],
        bookingEventId: updatedRow[10],
        bookingStatus: updatedRow[15],
        message: 'Existing lead/booking row updated in place.'
      }, 200);
    }

    // 7. Validate required fields for new row creation
    // Note: Immediate client-sync booking placeholders have booking_event_id before Google Calendar enrichment provides email
    var isClientSyncPlaceholder = isDiscoveryBooking && bookingEventId.length > 0 && !email;

    if (!isClientSyncPlaceholder) {
      if (!fullName || fullName.length < 2) {
        return createJsonResponse({
          success: false,
          error: 'Full name is required (minimum 2 characters).',
          code: 'VALIDATION_FAILED'
        }, 400);
      }

      if (!email || !isValidEmail(email)) {
        return createJsonResponse({
          success: false,
          error: 'A valid email address is required.',
          code: 'INVALID_EMAIL'
        }, 400);
      }
    } else if (!fullName) {
      fullName = 'Calendly Visitor (Awaiting Calendar Sync)';
    }

    // 8. Assemble new row data in strict 18-column order
    var rowData = [
      leadId,
      createdAt,
      leadType,
      fullName,
      email,
      phone,
      payload.company_name || payload.company || '',
      payload.company_website || '',
      payload.service_interest || payload.priority || '',
      payload.message || buildMessageDetails(payload),
      bookingEventId,
      payload.booking_date || '',
      payload.booking_time || '',
      payload.booking_timezone || '',
      payload.lead_source || 'Website',
      payload.booking_status || (isDiscoveryBooking ? 'Confirmed' : 'N/A'),
      payload.email_status || 'Pending',
      payload.follow_up_status || (isDiscoveryBooking ? 'Review Scheduled' : 'New')
    ];

    sheet.appendRow(rowData);
    Logger.log('[Success] Appended new lead ' + leadId + ' (' + leadType + ') for ' + fullName);

    return createJsonResponse({
      success: true,
      duplicate: false,
      updated: false,
      leadId: leadId,
      createdAt: createdAt,
      message: 'Lead successfully captured and saved to Google Sheet.'
    }, 200);

  } catch (err) {
    Logger.log('[Fatal Error] doPost exception: ' + err.toString());
    return createJsonResponse({
      success: false,
      error: 'An internal error occurred: ' + err.toString(),
      code: 'INTERNAL_ERROR'
    }, 500);
  } finally {
    if (lockAcquired) {
      lock.releaseLock();
    }
  }
}

/**
 * Health check / verification endpoint
 */
function doGet(e) {
  var scriptProps = PropertiesService.getScriptProperties();
  var spreadsheetId = scriptProps.getProperty('SPREADSHEET_ID');
  var tabName = scriptProps.getProperty('SHEET_TAB_NAME') || 'Leads';

  var status = {
    status: 'ONLINE',
    service: 'TRELLANO AI SOLUTIONS Lead Capture & Calendar Sync API',
    timestamp: new Date().toISOString(),
    configured: Boolean(spreadsheetId),
    tabName: tabName,
    supportsUpsert: true
  };

  return ContentService.createTextOutput(JSON.stringify(status, null, 2))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Ensures header row exists with styling
 */
function ensureHeaders(sheet) {
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();

  if (lastRow === 0 || lastCol === 0) {
    sheet.appendRow(EXPECTED_COLUMNS);
    var headerRange = sheet.getRange(1, 1, 1, EXPECTED_COLUMNS.length);
    headerRange.setFontWeight('bold');
    headerRange.setBackground('#F3EEFF');
    headerRange.setFontColor('#140F2B');
    sheet.setFrozenRows(1);
  }
}

/**
 * Finds an existing row in the sheet for deduplication or in-place upsert.
 * Priority order:
 * 1. Exact `booking_event_id` match (Column 11 / index 10)
 * 2. `previous_booking_event_id` match (for cancel-and-recreate reschedules)
 * 3. Exact `lead_id` match (Column 1 / index 0)
 * 4. Unenriched client-sync placeholder row (`email` empty, `lead_type === 'Discovery Call Booking'`)
 *    when an upsert arrives with a confirmed Google Calendar booking.
 * 5. Active Discovery Call Booking row for the same attendee `email` when rescheduling.
 */
function findMatchingRow(sheet, leadId, bookingEventId, previousBookingEventId, email, isDiscoveryBooking, isUpsert) {
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) {
    return { found: false, rowIndex: -1, rowValues: null };
  }

  var numRows = lastRow - 1;
  var data = sheet.getRange(2, 1, numRows, EXPECTED_COLUMNS.length).getValues();

  // Pass 1: Match by exact booking_event_id or previous_booking_event_id or lead_id
  for (var i = data.length - 1; i >= 0; i--) {
    var row = data[i];
    var rowLeadId = (row[0] || '').toString().trim();
    var rowBookingId = (row[10] || '').toString().trim();

    if (bookingEventId && rowBookingId === bookingEventId) {
      return { found: true, rowIndex: i + 2, rowValues: row };
    }
    if (previousBookingEventId && rowBookingId === previousBookingEventId) {
      return { found: true, rowIndex: i + 2, rowValues: row };
    }
    if (leadId && rowLeadId === leadId) {
      return { found: true, rowIndex: i + 2, rowValues: row };
    }
  }

  // Pass 2: If upserting a Discovery Call Booking with a real attendee email,
  // check for a recent unenriched client-sync placeholder row OR an active booking for the same email
  if (isUpsert && isDiscoveryBooking && email) {
    for (var j = data.length - 1; j >= 0; j--) {
      var candidate = data[j];
      var candLeadType = (candidate[2] || '').toString().trim();
      var candEmail = (candidate[4] || '').toString().trim().toLowerCase();
      var candSource = (candidate[14] || '').toString().trim();

      if (candLeadType === 'Discovery Call Booking' && !candEmail && candSource.indexOf('Client Sync') !== -1) {
        return { found: true, rowIndex: j + 2, rowValues: candidate };
      }
      if (candLeadType === 'Discovery Call Booking' && candEmail === email) {
        return { found: true, rowIndex: j + 2, rowValues: candidate };
      }
    }
  }

  return { found: false, rowIndex: -1, rowValues: null };
}

/**
 * Determines whether a matching row should be enriched even if `action` was not explicitly set to 'upsert'.
 */
function shouldEnrichExistingRow(existingRow, payload) {
  var existingEmail = (existingRow[4] || '').toString().trim();
  var incomingEmail = (payload.email || '').toString().trim();
  if (!existingEmail && incomingEmail) return true;

  var existingStatus = (existingRow[15] || '').toString().trim();
  var incomingStatus = (payload.booking_status || '').toString().trim();
  if (incomingStatus && incomingStatus !== existingStatus) return true;

  return false;
}

/**
 * Merges incoming payload fields into an existing 18-column row without wiping out
 * previously captured qualification context or lead_id.
 */
function mergeRowValues(existingRow, payload, fallbackLeadId, fallbackCreatedAt) {
  var existingLeadId = (existingRow[0] || '').toString().trim() || fallbackLeadId;
  var existingCreatedAt = (existingRow[1] || '').toString().trim() || fallbackCreatedAt;
  var existingLeadType = (existingRow[2] || '').toString().trim() || payload.lead_type || 'Discovery Call Booking';

  var existingName = (existingRow[3] || '').toString().trim();
  var incomingName = (payload.full_name || payload.name || '').toString().trim();
  var finalName = incomingName && incomingName.indexOf('Awaiting') === -1 ? incomingName : (existingName || incomingName);

  var existingEmail = (existingRow[4] || '').toString().trim().toLowerCase();
  var incomingEmail = (payload.email || '').toString().trim().toLowerCase();
  var finalEmail = incomingEmail || existingEmail;

  var finalPhone = (payload.phone || '').toString().trim() || (existingRow[5] || '').toString().trim();
  var finalCompany = (payload.company_name || payload.company || '').toString().trim() || (existingRow[6] || '').toString().trim();
  var finalWebsite = (payload.company_website || '').toString().trim() || (existingRow[7] || '').toString().trim();

  var existingInterest = (existingRow[8] || '').toString().trim();
  var incomingInterest = (payload.service_interest || payload.priority || '').toString().trim();
  var finalInterest = existingInterest && existingInterest.indexOf('Trade:') !== -1 && incomingInterest && incomingInterest.indexOf('Trade:') === -1
    ? existingInterest + ' | ' + incomingInterest
    : (incomingInterest || existingInterest);

  var existingMsg = (existingRow[9] || '').toString().trim();
  var incomingMsg = (payload.message || buildMessageDetails(payload) || '').toString().trim();
  var finalMsg = incomingMsg || existingMsg;

  var finalBookingEventId = (payload.booking_event_id || '').toString().trim() || (existingRow[10] || '').toString().trim();
  var finalBookingDate = (payload.booking_date || '').toString().trim() || (existingRow[11] || '').toString().trim();
  var finalBookingTime = (payload.booking_time || '').toString().trim() || (existingRow[12] || '').toString().trim();
  var finalBookingTz = (payload.booking_timezone || '').toString().trim() || (existingRow[13] || '').toString().trim();
  var finalLeadSource = (payload.lead_source || '').toString().trim() || (existingRow[14] || '').toString().trim();
  var finalBookingStatus = (payload.booking_status || '').toString().trim() || (existingRow[15] || '').toString().trim();
  var finalEmailStatus = (payload.email_status || '').toString().trim() || (existingRow[16] || '').toString().trim();
  var finalFollowUpStatus = (payload.follow_up_status || '').toString().trim() || (existingRow[17] || '').toString().trim();

  return [
    existingLeadId,
    existingCreatedAt,
    existingLeadType,
    finalName,
    finalEmail,
    finalPhone,
    finalCompany,
    finalWebsite,
    finalInterest,
    finalMsg,
    finalBookingEventId,
    finalBookingDate,
    finalBookingTime,
    finalBookingTz,
    finalLeadSource,
    finalBookingStatus,
    finalEmailStatus,
    finalFollowUpStatus
  ];
}

/**
 * Generates human-readable, unique Lead ID
 */
function generateUniqueLeadId(leadType) {
  var prefix = 'TRE-ENQ';
  if (leadType && leadType.toLowerCase().indexOf('pilot') !== -1) {
    prefix = 'TRE-PILOT';
  } else if (leadType && leadType.toLowerCase().indexOf('discovery') !== -1) {
    prefix = 'TRE-DISC';
  }

  var timestamp = Utilities.formatDate(new Date(), 'GMT', 'yyyyMMdd-HHmmss');
  var randomSuffix = Math.floor(1000 + Math.random() * 9000);
  return prefix + '-' + timestamp + '-' + randomSuffix;
}

/**
 * Compiles custom pilot or enquiry questionnaire responses into message column
 */
function buildMessageDetails(payload) {
  var parts = [];
  if (payload.message) parts.push(payload.message);
  if (payload.trucks) parts.push('Fleet Size: ' + payload.trucks);
  if (payload.currentSoftware) parts.push('Software: ' + payload.currentSoftware);
  if (payload.priority) parts.push('Priority Focus: ' + payload.priority);
  return parts.join(' | ');
}

/**
 * Simple email validation
 */
function isValidEmail(email) {
  var re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return re.test(email);
}

/**
 * Formats JSON response
 */
function createJsonResponse(data, statusCode) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}
