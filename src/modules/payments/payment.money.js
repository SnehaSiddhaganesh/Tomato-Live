const MAX_MINOR_UNITS = 999999999999n;

const toMinorUnits = (value) => {
  if (typeof value === 'bigint') {
    if (value < 0n || value > MAX_MINOR_UNITS) throw new RangeError('Invalid monetary amount');
    return value;
  }
  if (typeof value === 'number') {
    throw new RangeError('Monetary amounts must be strings or integer minor units');
  }
  if (typeof value !== 'string') throw new RangeError('Invalid monetary amount');

  const match = /^(0|[1-9]\d{0,9})(\.(\d{1,2}))?$/.exec(value);
  if (!match) throw new RangeError('Invalid monetary amount');
  const whole = BigInt(match[1]);
  const fraction = match[3] ? match[3].padEnd(2, '0') : '00';
  const minor = whole * 100n + BigInt(fraction);
  if (minor > MAX_MINOR_UNITS) throw new RangeError('Invalid monetary amount');
  return minor;
};

const formatMinorUnits = (minor) => {
  if (typeof minor !== 'bigint') throw new RangeError('Invalid monetary amount');
  if (minor < 0n || minor > MAX_MINOR_UNITS) throw new RangeError('Invalid monetary amount');
  const whole = minor / 100n;
  const fraction = (minor % 100n).toString().padStart(2, '0');
  return `${whole}.${fraction}`;
};

module.exports = { toMinorUnits, formatMinorUnits };
