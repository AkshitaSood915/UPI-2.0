import { NextResponse } from 'next/server';
import { getSystemHealthReport } from '@/lib/status';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const report = await getSystemHealthReport();
    return NextResponse.json(report, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      {
        status: 'DEGRADED',
        error: err.message,
        timestamp: new Date().toISOString(),
      },
      { status: 500 }
    );
  }
}
