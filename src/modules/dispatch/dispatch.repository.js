const location = require('../riders/location.repository');

const isDispatchable = (riderId) => location.isDispatchable(riderId);

const eligibleRiders = async (riderIds) => {
  const unique = [...new Set(riderIds.map((id) => String(id)))];
  const eligible = [];
  for (const riderId of unique) {
    if (await isDispatchable(riderId)) eligible.push(Number(riderId));
  }
  return eligible;
};

module.exports = { isDispatchable, eligibleRiders };
