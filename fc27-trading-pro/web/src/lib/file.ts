/** Lee un archivo de texto seleccionado por el usuario (CSV). */
export function readTextFile(file: File, maxBytes = 5_000_000): Promise<string> {
  if (file.size > maxBytes) return Promise.reject(new Error(`El archivo supera ${Math.round(maxBytes / 1e6)} MB`));
  return file.text();
}
