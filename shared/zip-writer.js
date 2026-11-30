// Store-only ZIP writer adapted from the GIF Viewer frame export.
(() => {
  const UTF8 = 0x0800;
  const DOS_EPOCH = 0x0021; // 1980-01-01
  const MAX_SHORT = 0xffff;
  const MAX_LONG = 0xffffffff;
  const encoder = new TextEncoder();
  const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (0xedb88320 & -(value & 1));
    return value;
  });

  function checksum(data) {
    let crc = -1;
    for (const value of data) crc = (crc >>> 8) ^ crcTable[(crc ^ value) & 0xff];
    return (crc ^ -1) >>> 0;
  }

  class ZipWriter {
    constructor() {
      this.files = [];
    }

    add(name, data) {
      if (typeof name !== 'string' || /[\\:\0]/.test(name)
          || name.split('/').some(part => !part || part === '.' || part === '..')) {
        throw new Error('ZIP entry names must use safe relative paths.');
      }
      if (!(data instanceof Uint8Array)) throw new TypeError('ZIP entry data must be bytes.');
      this.files.push({ name, data });
    }

    finish() {
      if (this.files.length >= MAX_SHORT) throw new RangeError('Too many files for a standard ZIP.');
      const localParts = [];
      const centralParts = [];
      let offset = 0;
      let centralSize = 0;

      for (const { name, data } of this.files) {
        const nameBytes = encoder.encode(name);
        if (nameBytes.length > MAX_SHORT || offset + 30 + nameBytes.length + data.length >= MAX_LONG) {
          throw new RangeError('File or archive is too large for a standard ZIP.');
        }
        const crc = checksum(data);
        const local = new Uint8Array(30 + nameBytes.length);
        const view = new DataView(local.buffer);
        view.setUint32(0, 0x04034b50, true);
        view.setUint16(4, 20, true);
        view.setUint16(6, UTF8, true);
        view.setUint16(12, DOS_EPOCH, true);
        view.setUint32(14, crc, true);
        view.setUint32(18, data.length, true);
        view.setUint32(22, data.length, true);
        view.setUint16(26, nameBytes.length, true);
        local.set(nameBytes, 30);
        localParts.push(local, data);

        const central = new Uint8Array(46 + nameBytes.length);
        const entry = new DataView(central.buffer);
        entry.setUint32(0, 0x02014b50, true);
        entry.setUint16(4, 20, true);
        entry.setUint16(6, 20, true);
        entry.setUint16(8, UTF8, true);
        entry.setUint16(14, DOS_EPOCH, true);
        entry.setUint32(16, crc, true);
        entry.setUint32(20, data.length, true);
        entry.setUint32(24, data.length, true);
        entry.setUint16(28, nameBytes.length, true);
        entry.setUint32(42, offset, true);
        central.set(nameBytes, 46);
        centralParts.push(central);
        offset += local.length + data.length;
        centralSize += central.length;
      }

      if (offset + centralSize + 22 >= MAX_LONG) throw new RangeError('Archive is too large for a standard ZIP.');
      const end = new Uint8Array(22);
      const endView = new DataView(end.buffer);
      endView.setUint32(0, 0x06054b50, true);
      endView.setUint16(8, this.files.length, true);
      endView.setUint16(10, this.files.length, true);
      endView.setUint32(12, centralSize, true);
      endView.setUint32(16, offset, true);
      return new Blob(localParts.concat(centralParts, end), { type: 'application/zip' });
    }
  }

  window.ZipWriter = ZipWriter;
})();
