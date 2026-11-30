import '../zip-writer.js';

export async function createZipBlob(entries) {
  const archive = new window.ZipWriter();
  const encoder = new TextEncoder();
  for (const [path, content] of Object.entries(entries)) {
    const data = typeof content === 'string' ? encoder.encode(content) : new Uint8Array(await content.arrayBuffer());
    archive.add(path, data);
  }
  return archive.finish();
}
