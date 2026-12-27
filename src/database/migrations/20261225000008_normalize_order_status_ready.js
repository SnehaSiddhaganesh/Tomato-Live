exports.up = async (knex) => {
  await knex.raw("UPDATE orders SET status = 'READY' WHERE status = 'READY_FOR_PICKUP'");
  await knex.raw("UPDATE order_status_history SET from_status = 'READY' WHERE from_status = 'READY_FOR_PICKUP'");
  await knex.raw("UPDATE order_status_history SET to_status = 'READY' WHERE to_status = 'READY_FOR_PICKUP'");
  await knex.raw('ALTER TABLE orders DROP CHECK chk_orders_status');
  await knex.raw(`ALTER TABLE orders ADD CONSTRAINT chk_orders_status
    CHECK (status IN ('PLACED', 'ACCEPTED', 'REJECTED', 'READY', 'PICKED_UP',
      'DELIVERED', 'CANCELLED'))`);
  await knex.raw('ALTER TABLE order_status_history DROP CHECK chk_history_from');
  await knex.raw('ALTER TABLE order_status_history DROP CHECK chk_history_to');
  await knex.raw(`ALTER TABLE order_status_history ADD CONSTRAINT chk_history_from
    CHECK (from_status IN ('PLACED', 'ACCEPTED', 'REJECTED', 'READY', 'PICKED_UP',
      'DELIVERED', 'CANCELLED'))`);
  await knex.raw(`ALTER TABLE order_status_history ADD CONSTRAINT chk_history_to
    CHECK (to_status IN ('PLACED', 'ACCEPTED', 'REJECTED', 'READY', 'PICKED_UP',
      'DELIVERED', 'CANCELLED'))`);
};

exports.down = async (knex) => {
  await knex.raw("UPDATE orders SET status = 'READY_FOR_PICKUP' WHERE status = 'READY'");
  await knex.raw("UPDATE order_status_history SET from_status = 'READY_FOR_PICKUP' WHERE from_status = 'READY'");
  await knex.raw("UPDATE order_status_history SET to_status = 'READY_FOR_PICKUP' WHERE to_status = 'READY'");
  await knex.raw('ALTER TABLE orders DROP CHECK chk_orders_status');
  await knex.raw(`ALTER TABLE orders ADD CONSTRAINT chk_orders_status
    CHECK (status IN ('PLACED', 'ACCEPTED', 'REJECTED', 'PREPARING',
      'READY_FOR_PICKUP', 'PICKED_UP', 'DELIVERED', 'CANCELLED'))`);
  await knex.raw('ALTER TABLE order_status_history DROP CHECK chk_history_from');
  await knex.raw('ALTER TABLE order_status_history DROP CHECK chk_history_to');
  await knex.raw(`ALTER TABLE order_status_history ADD CONSTRAINT chk_history_from
    CHECK (from_status IN ('PLACED', 'ACCEPTED', 'REJECTED', 'PREPARING',
      'READY_FOR_PICKUP', 'PICKED_UP', 'DELIVERED', 'CANCELLED'))`);
  await knex.raw(`ALTER TABLE order_status_history ADD CONSTRAINT chk_history_to
    CHECK (to_status IN ('PLACED', 'ACCEPTED', 'REJECTED', 'PREPARING',
      'READY_FOR_PICKUP', 'PICKED_UP', 'DELIVERED', 'CANCELLED'))`);
};
