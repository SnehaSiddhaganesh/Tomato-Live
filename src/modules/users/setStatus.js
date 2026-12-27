// Approves, suspends or deactivates an account: node setStatus.js <userId> <status>
const database = require('../../database/pool');
const users = require('./users.repository');

const STATUSES = ['PENDING', 'ACTIVE', 'SUSPENDED', 'DEACTIVATED'];

const setStatus = async (id, status) => {
  if (!/^[1-9]\d*$/.test(String(id)) || !STATUSES.includes(status)) {
    throw new Error(`Usage: npm run user:status -- <userId> <${STATUSES.join('|')}>`);
  }
  const result = await users.setStatus(Number(id), status);
  if (result.affectedRows === 0) throw new Error(`No user with id ${id}`);
};

module.exports = setStatus;

if (require.main === module) {
  const [id, status] = process.argv.slice(2);
  setStatus(id, status)
    .then(() => console.log(`User ${id} is now ${status}`))
    .catch((err) => {
      console.error(err.message);
      process.exitCode = 1;
    })
    .finally(() => database.close());
}
