import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: {
    // Engine tests run in Node; UI tests opt in to jsdom with a
    // "@vitest-environment jsdom" comment at the top of the file.
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
