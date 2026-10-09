"use client";
import React, { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap, Circle } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';

// Fix Leaflet default icon paths in Next.js
const userIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-blue.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

const providerIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-green.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

const optimalIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-gold.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
  iconSize: [28, 45],
  iconAnchor: [14, 45],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

const ChangeView = ({ center, zoom }) => {
  const map = useMap();
  useEffect(() => {
    if (center && center[0] && center[1]) {
      map.setView(center, zoom || map.getZoom());
    }
  }, [center, zoom, map]);
  return null;
};

export default function MapComponent({
  center = [28.6139, 77.2090],
  zoom = 13,
  userLocation = null,
  providers = [],
  optimalProviderId = null,
  onSelectProvider = null,
}) {
  const mapCenter = userLocation
    ? [userLocation.latitude, userLocation.longitude]
    : center;

  return (
    <div style={{ height: '100%', width: '100%', minHeight: '350px' }}>
      <MapContainer
        center={mapCenter}
        zoom={zoom}
        style={{ height: '100%', width: '100%', borderRadius: '12px' }}
      >
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        />
        <ChangeView center={mapCenter} zoom={zoom} />

        {/* User Location Marker */}
        {userLocation && (
          <>
            <Marker position={[userLocation.latitude, userLocation.longitude]} icon={userIcon}>
              <Popup>
                <div style={{ color: '#000', fontWeight: 'bold' }}>
                  📍 Your Location<br />
                  <span style={{ fontSize: '11px', color: '#666' }}>
                    {userLocation.latitude.toFixed(4)}, {userLocation.longitude.toFixed(4)}
                  </span>
                </div>
              </Popup>
            </Marker>
            <Circle
              center={[userLocation.latitude, userLocation.longitude]}
              radius={2000}
              pathOptions={{ color: '#3b82f6', fillColor: '#3b82f6', fillOpacity: 0.1 }}
            />
          </>
        )}

        {/* Provider Markers */}
        {providers.map((p, idx) => {
          const lat = Number(p.latitude);
          const lng = Number(p.longitude);
          if (!lat || !lng) return null;

          const isOptimal = optimalProviderId && (p.upi_id === optimalProviderId);
          const icon = isOptimal ? optimalIcon : providerIcon;

          return (
            <Marker
              key={p.upi_id || idx}
              position={[lat, lng]}
              icon={icon}
              eventHandlers={{
                click: () => onSelectProvider && onSelectProvider(p),
              }}
            >
              <Popup>
                <div style={{ color: '#000' }}>
                  <div style={{ fontWeight: 'bold', fontSize: '13px' }}>
                    {isOptimal ? '⭐ Optimal ATM Match' : '💵 Cash Provider'}
                  </div>
                  <div style={{ fontSize: '12px', margin: '4px 0' }}>
                    <strong>ID:</strong> {p.upi_id}<br />
                    <strong>Cash Reserve:</strong> ₹{p.available_cash || 5000}<br />
                    <strong>Reliability:</strong> {p.reliability_score || 95}%<br />
                    {p.distance_km && <div><strong>Distance:</strong> {p.distance_km} km</div>}
                  </div>
                  {onSelectProvider && (
                    <button
                      onClick={() => onSelectProvider(p)}
                      style={{
                        background: '#2563eb',
                        color: '#fff',
                        border: 'none',
                        padding: '4px 8px',
                        borderRadius: '4px',
                        fontSize: '11px',
                        cursor: 'pointer',
                        marginTop: '4px',
                        width: '100%',
                      }}
                    >
                      Select Provider
                    </button>
                  )}
                </div>
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>
    </div>
  );
}
