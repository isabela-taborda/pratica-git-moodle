export default {
  esbuild: {
    jsx: 'automatic'
  },
  test: {
    environment: 'node',
    globals: true,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/services/**/*.ts'],
      thresholds: {
        lines: 70,
        functions: 70,
        branches: 70
      }
    }
  }
};
