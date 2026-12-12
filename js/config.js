export const SHEET_ID = '137K_I463hQ1ViWwJuw319sAszFs0CxfLKF9N6HrzkY4';

export const SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit`;

// Pages opened from this computer for testing use their own channel, so they can never reach the real game.
const testing = typeof location === 'undefined' || ['', 'localhost', '127.0.0.1'].includes(location.hostname);

export const CHANNEL = testing ? 'festive-test' : 'festive2';

export const SESSION_KEY = 'ff-session-v2';

export const SESSION_HOURS = 12;
