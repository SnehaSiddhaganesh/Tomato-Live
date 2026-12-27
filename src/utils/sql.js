// Builds "SET a = ?, b = ?" from a fixed field-to-column map. Fields outside the map are ignored,
// so request data never chooses a column name.
const assignments = (changes, columns) => {
  const fields = Object.keys(columns).filter((field) => changes[field] !== undefined);
  return {
    clause: fields.map((field) => `${columns[field]} = ?`).join(', '),
    values: fields.map((field) => changes[field]),
  };
};

module.exports = { assignments };
