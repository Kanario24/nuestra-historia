import { defineConfig } from 'tsup';
export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node20',
  outDir: 'dist',
  clean: true,
  // El paquete compartido es TypeScript fuente: se incluye en el bundle.
  noExternal: ['@fc27/shared'],
});
