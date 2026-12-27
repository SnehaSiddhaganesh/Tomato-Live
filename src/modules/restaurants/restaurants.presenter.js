const publicRestaurant = (row) => ({
  id: row.id,
  name: row.name,
  phone: row.phone,
  address: row.address,
  latitude: Number(row.latitude),
  longitude: Number(row.longitude),
  isOpen: Boolean(row.is_open),
});

// For the owner and admins.
const ownedRestaurant = (row) => ({ ...publicRestaurant(row), ownerUserId: row.owner_user_id });

const menuItem = (row) => ({
  id: row.id,
  restaurantId: row.restaurant_id,
  name: row.name,
  description: row.description,
  price: row.price, // string, e.g. "149.90"
  isAvailable: Boolean(row.is_available),
});

module.exports = { publicRestaurant, ownedRestaurant, menuItem };
