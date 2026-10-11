import { EventEmitter } from 'events';

// Global singleton EventEmitter across Next.js App Router API requests
if (!global._atmEvents) {
  global._atmEvents = new EventEmitter();
  global._atmEvents.setMaxListeners(200);
}

export const atmEvents = global._atmEvents;

/**
 * Broadcast an Anytime ATM state change to all connected SSE clients
 * @param {string} type - Event type (e.g. 'ATM_CREATED', 'ATM_ACCEPTED', 'PAYMENT_CONFIRMED', 'ATM_COMPLETED')
 * @param {object} data - ATM request record
 */
export function broadcastAtmUpdate(type, data) {
  try {
    atmEvents.emit('atm_update', {
      type,
      data,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('Error broadcasting ATM event:', err);
  }
}
