const EARTH_RADIUS_KM = 6371.0088;

const haversineKm = (from, to) => {
  if (!from || !to ||
      !Number.isFinite(from.latitude) || !Number.isFinite(from.longitude) ||
      !Number.isFinite(to.latitude) || !Number.isFinite(to.longitude)) {
    return null;
  }
  const toRadians = (degrees) => degrees * Math.PI / 180;
  const dLat = toRadians(to.latitude - from.latitude);
  const dLon = toRadians(to.longitude - from.longitude);
  const lat1 = toRadians(from.latitude);
  const lat2 = toRadians(to.latitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const estimateEta = ({
  status,
  rider,
  restaurant,
  customer,
  averageSpeedKph,
  preparationSeconds,
}) => {
  if (!Number.isFinite(averageSpeedKph) || averageSpeedKph <= 0) {
    throw new RangeError('averageSpeedKph must be positive');
  }
  if (!Number.isInteger(preparationSeconds) || preparationSeconds < 0) {
    throw new RangeError('preparationSeconds must be a non-negative integer');
  }
  if (status === 'DELIVERED') {
    return {
      estimate: true,
      label: 'estimated',
      status,
      etaSeconds: 0,
      distanceKm: 0,
      pickupDistanceKm: 0,
      deliveryDistanceKm: 0,
      preparationSeconds: 0,
    };
  }

  let pickupDistanceKm = null;
  let deliveryDistanceKm = null;

  if (status === 'PICKED_UP') {
    deliveryDistanceKm = haversineKm(rider, customer);
  } else if (status === 'ACCEPTED' || status === 'READY') {
    pickupDistanceKm = haversineKm(rider, restaurant);
    deliveryDistanceKm = haversineKm(restaurant, customer);
  } else {
    pickupDistanceKm = null;
    deliveryDistanceKm = haversineKm(restaurant, customer);
  }

  const knownDistanceKm =
    (pickupDistanceKm ?? 0) + (deliveryDistanceKm ?? 0);
  const travelSeconds = knownDistanceKm > 0
    ? Math.ceil((knownDistanceKm / averageSpeedKph) * 3600)
    : null;
  const prep =
    status === 'PICKED_UP' || status === 'DELIVERED'
      ? 0
      : preparationSeconds;

  return {
    estimate: true,
    label: 'estimated',
    status,
    etaSeconds: travelSeconds === null ? null : travelSeconds + prep,
    distanceKm: knownDistanceKm > 0 ? Number(knownDistanceKm.toFixed(3)) : null,
    pickupDistanceKm: pickupDistanceKm === null ? null : Number(pickupDistanceKm.toFixed(3)),
    deliveryDistanceKm: deliveryDistanceKm === null ? null : Number(deliveryDistanceKm.toFixed(3)),
    preparationSeconds: prep,
  };
};

module.exports = { EARTH_RADIUS_KM, haversineKm, estimateEta };
