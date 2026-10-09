import { NextResponse } from 'next/server';
import { upsertLocation, findNearbyLocations, addNotification } from '../../../lib/db';

export async function POST(req) {
  try {
    const { latitude, longitude, upiId, amount = 2000, username } = await req.json();

    if (!latitude || !longitude || !upiId) {
      return NextResponse.json(
        { message: 'Latitude, longitude, and UPI ID are required.' },
        { status: 400 }
      );
    }

    const cleanUpi = upiId.replace(/^"(.*)"$/, '$1').trim();

    // Save seeker's current location
    await upsertLocation(latitude, longitude, cleanUpi, false, 0, 100);

    // Retrieve candidate nearby providers and users
    let nearbyUsers = await findNearbyLocations(latitude, longitude, 15, false);

    // Filter out the seeker themselves
    nearbyUsers = nearbyUsers.filter(u => u.upi_id.toLowerCase() !== cleanUpi.toLowerCase());

    // Try calling Python Graph Optimization service if available
    const mlUrl = process.env.ML_SERVICE_URL || 'http://localhost:8000';
    let optimizedMatch = null;
    let optimizationApplied = false;

    if (nearbyUsers.length > 0) {
      try {
        const pyRes = await fetch(`${mlUrl}/api/v1/optimize/match-provider`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            seeker_lat: Number(latitude),
            seeker_lng: Number(longitude),
            seeker_upi: cleanUpi,
            amount: Number(amount),
            providers: nearbyUsers.map(u => ({
              upi_id: u.upi_id,
              latitude: Number(u.latitude),
              longitude: Number(u.longitude),
              available_cash: Number(u.available_cash || 5000),
              reliability_score: Number(u.reliability_score || 95),
            })),
          }),
        });

        if (pyRes.ok) {
          const pyData = await pyRes.json();
          if (pyData.ranked_providers) {
            nearbyUsers = pyData.ranked_providers;
            optimizedMatch = pyData.optimal_match;
            optimizationApplied = true;
          }
        }
      } catch (mlErr) {
        // Python microservice offline - calculate in-process graph distance score
        nearbyUsers = nearbyUsers.map(u => {
          const dLat = Number(u.latitude) - Number(latitude);
          const dLng = Number(u.longitude) - Number(longitude);
          const distKm = Math.sqrt(dLat * dLat + dLng * dLng) * 111;
          const cashSufficiency = Math.min(1.0, (Number(u.available_cash) || 5000) / Number(amount));
          const rel = (Number(u.reliability_score) || 95) / 100;
          // Multi-factor graph score (lower is better)
          const score = (0.5 * (distKm / 10)) + (0.3 * (1 - cashSufficiency)) + (0.2 * (1 - rel));
          return {
            ...u,
            distance_km: Number(distKm.toFixed(2)),
            graph_score: Number(score.toFixed(3)),
            cash_sufficient: (Number(u.available_cash) || 5000) >= Number(amount),
          };
        }).sort((a, b) => a.graph_score - b.graph_score);

        if (nearbyUsers.length > 0) {
          optimizedMatch = nearbyUsers[0];
          optimizationApplied = true;
        }
      }
    }

    // Notify nearby providers of the cash seeker
    for (const provider of nearbyUsers.slice(0, 5)) {
      await addNotification(
        provider.upi_id,
        `Cash Seeker ${cleanUpi} requested ₹${amount} nearby (${provider.distance_km || 1.2} km away).`,
        'CASH_REQUEST'
      );
    }

    // Confirmation notification for seeker
    await addNotification(
      cleanUpi,
      `Found ${nearbyUsers.length} nearby Anytime ATM cash providers. ${optimizedMatch ? `Optimal match: ${optimizedMatch.upi_id}` : ''}`,
      'SEARCH_RESULT'
    );

    return NextResponse.json({
      message: 'Location saved and nearby cash providers discovered.',
      nearbyUsers,
      optimalMatch: optimizedMatch,
      optimizationApplied,
    }, { status: 200 });

  } catch (error) {
    console.error('Error in /api/loc:', error);
    return NextResponse.json({ message: 'Server error searching providers' }, { status: 500 });
  }
}