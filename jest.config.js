const base = { testEnvironment: 'node' };

module.exports = {
  collectCoverageFrom: ['app.js', 'src/**/*.js'],
  projects: [
    {
      ...base,
      displayName: 'unit',
      testMatch: ['<rootDir>/tests/*.test.js', '<rootDir>/tests/unit/**/*.test.js'],
      setupFiles: ['<rootDir>/tests/config/setup.unit.js'],
    },
    {
      ...base,
      displayName: 'integration',
      testMatch: ['<rootDir>/tests/integration/**/*.test.js'],
      setupFiles: ['<rootDir>/tests/config/setup.integration.js'],
      globalSetup: '<rootDir>/tests/config/globalSetup.js',
      globalTeardown: '<rootDir>/tests/config/globalTeardown.js',
    },
  ],
};
