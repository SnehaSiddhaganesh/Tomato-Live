jest.mock('../../src/database/pool', () => ({
  query: jest.fn(),
}));

const database = require('../../src/database/pool');
const restaurants = require('../../src/modules/restaurants/restaurants.repository');

describe('restaurant repository pagination SQL', () => {
  beforeEach(() => {
    database.query.mockReset();
  });

  it('uses validated numeric LIMIT and OFFSET literals for public lists', async () => {
    database.query.mockResolvedValue([]);
    await restaurants.listVisible({ page: 2, limit: 20 });

    expect(database.query).toHaveBeenCalledWith(
      expect.stringContaining('ORDER BY r.id LIMIT 20 OFFSET 20')
    );
    expect(database.query.mock.calls[0][1]).toBeUndefined();
  });

  it('uses safe owner pagination while preserving the owner id parameter', async () => {
    database.query.mockResolvedValue([]);
    await restaurants.listByOwner(7, { page: 3, limit: 10 });

    expect(database.query).toHaveBeenCalledWith(
      expect.stringContaining('WHERE r.owner_user_id = ? ORDER BY r.id LIMIT 10 OFFSET 20'),
      [7]
    );
  });
});
