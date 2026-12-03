import React from 'react';
import { DownloadIcon } from './Icons';
import { downloadExcel } from '../utils/excelExport';
import './ExcelExportButton.css';

export default function ExcelExportButton({ rows, columns, filename, disabled = false }) {
  return (
    <button type="button" className="excel-export-button" disabled={disabled || !rows.length}
      onClick={() => downloadExcel(filename, columns.map(([header]) => header),
        rows.map(row => columns.map(([, value]) => value(row))))}>
      <DownloadIcon size={15} aria-hidden="true" /> Download Excel
    </button>
  );
}
