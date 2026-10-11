import { atmEvents } from '../../../../lib/events';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      // 1. Initial handshake packet
      try {
        const initData = `data: ${JSON.stringify({ type: 'CONNECTED', timestamp: new Date().toISOString() })}\n\n`;
        controller.enqueue(encoder.encode(initData));
      } catch (e) {}

      // 2. Real-time ATM state change listener
      const onAtmUpdate = (payload) => {
        try {
          const msg = `data: ${JSON.stringify(payload)}\n\n`;
          controller.enqueue(encoder.encode(msg));
        } catch (err) {
          // Stream might have closed
        }
      };

      atmEvents.on('atm_update', onAtmUpdate);

      // 3. Heartbeat keep-alive every 20 seconds
      const heartbeatInterval = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(': heartbeat\n\n'));
        } catch (e) {
          clearInterval(heartbeatInterval);
        }
      }, 20000);

      // 4. Cleanup on client disconnect / tab close
      req.signal.addEventListener('abort', () => {
        clearInterval(heartbeatInterval);
        atmEvents.off('atm_update', onAtmUpdate);
        try {
          controller.close();
        } catch (e) {}
      });
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
    },
  });
}
