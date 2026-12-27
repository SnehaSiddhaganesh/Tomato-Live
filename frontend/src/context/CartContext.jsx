import { createContext, useContext, useMemo, useState } from 'react';

const CartContext = createContext(null);
const storageKey = 'tomato-live-cart';

const readCart = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved && Array.isArray(saved.items)) {
      return { restaurantId: saved.restaurantId ?? null, restaurantName: saved.restaurantName || '', items: saved.items, checkoutKey: saved.checkoutKey || null };
    }
    return { restaurantId: null, restaurantName: '', items: [], checkoutKey: null };
  } catch {
    return { restaurantId: null, restaurantName: '', items: [], checkoutKey: null };
  }
};

const createCheckoutKey = () => {
  if (globalThis.crypto?.randomUUID) return `checkout-${globalThis.crypto.randomUUID()}`;
  return `checkout-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
};

export function CartProvider({ children }) {
  const [cart, setCart] = useState(readCart);

  const persist = (next) => {
    setCart(next);
    localStorage.setItem(storageKey, JSON.stringify(next));
  };

  const addItem = ({ restaurantId, restaurantName, item }) => {
    if (!item.isAvailable) return { conflict: false, unavailable: true };
    if (cart.restaurantId !== null && String(cart.restaurantId) !== String(restaurantId)) {
      return { conflict: true };
    }
    const existing = cart.items.find((entry) => entry.menuItemId === item.id);
    const nextItems = existing
      ? cart.items.map((entry) =>
          entry.menuItemId === item.id ? { ...entry, quantity: entry.quantity + 1 } : entry
        )
      : [
          ...cart.items,
          {
            menuItemId: item.id,
            name: item.name,
            price: item.price,
            quantity: 1,
          },
        ];
    persist({ restaurantId, restaurantName, items: nextItems, checkoutKey: null });
    return { conflict: false, unavailable: false };
  };

  const updateQuantity = (menuItemId, quantity) => {
    const nextQuantity = Math.max(0, Math.min(100, Number(quantity)));
    persist({
      ...cart,
      items: nextQuantity === 0
        ? cart.items.filter((entry) => entry.menuItemId !== menuItemId)
        : cart.items.map((entry) =>
            entry.menuItemId === menuItemId ? { ...entry, quantity: nextQuantity } : entry
          ),
      checkoutKey: null,
    });
  };

  const removeItem = (menuItemId) => updateQuantity(menuItemId, 0);

  const clearCart = () => persist({ restaurantId: null, restaurantName: '', items: [], checkoutKey: null });

  const beginCheckoutAttempt = () => {
    if (cart.checkoutKey) return cart.checkoutKey;
    const key = createCheckoutKey();
    persist({ ...cart, checkoutKey: key });
    return key;
  };

  const resetCheckoutKey = () => {
    if (cart.checkoutKey) persist({ ...cart, checkoutKey: null });
  };

  const subtotal = cart.items.reduce(
    (total, entry) => total + (Number(entry.price) * entry.quantity),
    0
  );

  const itemCount = cart.items.reduce((total, item) => total + item.quantity, 0);
  const value = useMemo(
    () => ({
      cart,
      itemCount,
      subtotal,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      beginCheckoutAttempt,
      resetCheckoutKey,
    }),
    [cart, itemCount, subtotal]
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export const useCart = () => useContext(CartContext);
