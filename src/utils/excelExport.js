const encoder = new TextEncoder();
const sheetNamespace = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const documentRelations = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageRelations = 'http://schemas.openxmlformats.org/package/2006/relationships';
const xmlHeader = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

// Inline strings keep leading zeros and prevent user-entered text from executing as formulas.
const escapeXml = value => String(value ?? '').slice(0, 32767).replace(
  /[&<>\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,
  character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[character] || '')
);

const columnName = index => {
  let name = '';
  for (let column = index + 1; column > 0; column = Math.floor((column - 1) / 26)) {
    name = String.fromCharCode(65 + (column - 1) % 26) + name;
  }
  return name;
};

function worksheetXml(headers, rows) {
  const cells = [headers, ...rows].map((row, index) => {
    const rowNumber = index + 1;
    return '<row r="' + rowNumber + '">' + row.map((value, column) => {
      const reference = columnName(column) + rowNumber;
      if (typeof value === 'number' && Number.isFinite(value)) {
        return '<c r="' + reference + '"><v>' + value + '</v></c>';
      }
      return '<c r="' + reference + '" t="inlineStr"><is><t xml:space="preserve">' + escapeXml(value) + '</t></is></c>';
    }).join('') + '</row>';
  }).join('');
  const columns = headers.map((header, index) => {
    const width = Math.max(14, Math.min(42, String(header).length + 8));
    return '<col min="' + (index + 1) + '" max="' + (index + 1) + '" width="' + width + '" customWidth="1"/>';
  }).join('');
  return xmlHeader + '<worksheet xmlns="' + sheetNamespace + '">' +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    '<cols>' + columns + '</cols><sheetData>' + cells + '</sheetData>' +
    '<autoFilter ref="A1:' + columnName(headers.length - 1) + (rows.length + 1) + '"/></worksheet>';
}

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  return crc;
});

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

// XLSX is a ZIP archive of XML parts. Store the parts directly to avoid a runtime dependency.
function zipParts(files) {
  const entries = [];
  const directory = [];
  let offset = 0;
  let directorySize = 0;
  for (const [path, contents] of Object.entries(files)) {
    const name = encoder.encode(path);
    const data = encoder.encode(contents);
    const crc = crc32(data);
    const local = new Uint8Array(30 + name.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(12, 33, true);
    localView.setUint32(14, crc, true);
    localView.setUint32(18, data.length, true);
    localView.setUint32(22, data.length, true);
    localView.setUint16(26, name.length, true);
    local.set(name, 30);
    entries.push(local, data);

    const central = new Uint8Array(46 + name.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(14, 33, true);
    centralView.setUint32(16, crc, true);
    centralView.setUint32(20, data.length, true);
    centralView.setUint32(24, data.length, true);
    centralView.setUint16(28, name.length, true);
    centralView.setUint32(42, offset, true);
    central.set(name, 46);
    directory.push(central);
    offset += local.length + data.length;
    directorySize += central.length;
  }

  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, directory.length, true);
  end.setUint16(10, directory.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return [...entries, ...directory, end.buffer];
}

export function createExcelWorkbook(headers, rows) {
  const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const files = {
    '[Content_Types].xml': xmlHeader + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels': xmlHeader + '<Relationships xmlns="' + packageRelations + '">' +
      '<Relationship Id="rId1" Type="' + documentRelations + '/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': xmlHeader + '<workbook xmlns="' + sheetNamespace + '" xmlns:r="' + documentRelations + '">' +
      '<bookViews><workbookView/></bookViews><sheets><sheet name="Report" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': xmlHeader + '<Relationships xmlns="' + packageRelations + '">' +
      '<Relationship Id="rId1" Type="' + documentRelations + '/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': worksheetXml(headers, rows),
  };
  return new Blob(zipParts(files), { type: mime });
}

export function downloadExcel(filename, headers, rows) {
  const url = URL.createObjectURL(createExcelWorkbook(headers, rows));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename + '.xlsx';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
