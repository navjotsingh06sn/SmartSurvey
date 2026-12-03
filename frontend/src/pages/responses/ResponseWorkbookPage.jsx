import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw, Table2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../../services/api';

function displayCell(value) {
  if (value === null || value === undefined) return '';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

export default function ResponseWorkbookPage() {
  const [sheets, setSheets] = useState([]);
  const [selectedSurveyId, setSelectedSurveyId] = useState('');
  const [filter, setFilter] = useState('');
  const [sortDirection, setSortDirection] = useState('newest');
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  const loadWorkbook = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) {
      setLoading(true);
      setError('');
    }
    try {
      const { data } = await api.get('/responses/workbook');
      setSheets(data.sheets || []);
      setSelectedSurveyId((current) => data.sheets?.some((sheet) => sheet.survey_id === current)
        ? current
        : data.sheets?.[0]?.survey_id || '');
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not load the response workbook.');
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWorkbook();
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadWorkbook({ quiet: true });
    }, 15000);
    return () => window.clearInterval(interval);
  }, [loadWorkbook]);

  const selectedSheet = sheets.find((sheet) => sheet.survey_id === selectedSurveyId);
  const visibleRows = useMemo(() => {
    if (!selectedSheet) return [];
    const query = filter.trim().toLocaleLowerCase();
    const filtered = selectedSheet.rows.filter((row) => !query || selectedSheet.columns.some((column) =>
      displayCell(row[column.key]).toLocaleLowerCase().includes(query)
    ));
    return [...filtered].sort((a, b) => {
      const dateOrder = String(a.submitted_at || '').localeCompare(String(b.submitted_at || ''));
      return sortDirection === 'newest' ? -dateOrder : dateOrder;
    });
  }, [filter, selectedSheet, sortDirection]);

  const downloadWorkbook = async () => {
    setExporting(true);
    setError('');
    try {
      const { data } = await api.get('/responses/export.xlsx', { responseType: 'blob' });
      const url = URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'smart-survey-responses.xlsx';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not download the Excel workbook.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="response-workbook-page">
      <div className="page-header response-review-header">
        <div>
          <h1 className="page-title">Survey Response Workbook</h1>
          <p className="page-subtitle">Live worksheets built from saved survey responses.</p>
        </div>
        <div className="response-workbook-actions">
          <button type="button" className="btn btn-secondary" onClick={loadWorkbook} disabled={loading}>
            <RefreshCw size={16} /> Refresh
          </button>
          <button type="button" className="btn btn-primary" onClick={downloadWorkbook} disabled={exporting}>
            <Download size={16} /> {exporting ? 'Preparing…' : 'Download .xlsx'}
          </button>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {loading ? <div className="card empty-state">Loading workbook…</div> : sheets.length === 0 ? (
        <div className="card empty-state"><Table2 size={24} /><p>No surveys are available yet.</p></div>
      ) : (
        <section className="card response-workbook-card">
          <div className="response-workbook-tabs" role="tablist" aria-label="Survey worksheets">
            {sheets.map((sheet) => (
              <button
                key={sheet.survey_id}
                id={`workbook-tab-${sheet.survey_id}`}
                type="button"
                role="tab"
                aria-selected={selectedSurveyId === sheet.survey_id}
                className={`response-workbook-tab ${selectedSurveyId === sheet.survey_id ? 'selected' : ''}`}
                onClick={() => { setSelectedSurveyId(sheet.survey_id); setFilter(''); }}
              >
                {sheet.title} <span>{sheet.response_count}</span>
              </button>
            ))}
          </div>

          {selectedSheet && (
            <div role="tabpanel" aria-labelledby={`workbook-tab-${selectedSheet.survey_id}`}>
              <div className="response-workbook-toolbar">
                <div>
                  <h2>{selectedSheet.title}</h2>
                  <p>{selectedSheet.response_count} saved response{selectedSheet.response_count === 1 ? '' : 's'} · Survey ID {selectedSheet.survey_id}</p>
                </div>
                <div className="response-workbook-controls">
                  <input
                    className="form-control"
                    type="search"
                    aria-label="Filter worksheet rows"
                    placeholder="Filter rows…"
                    value={filter}
                    onChange={(event) => setFilter(event.target.value)}
                  />
                  <select className="form-control" aria-label="Sort response rows" value={sortDirection} onChange={(event) => setSortDirection(event.target.value)}>
                    <option value="newest">Newest first</option>
                    <option value="oldest">Oldest first</option>
                  </select>
                  <Link className="btn btn-secondary" to={`/responses?survey_id=${selectedSheet.survey_id}`}>Response details</Link>
                </div>
              </div>

              <div className="response-workbook-table-wrap" tabIndex="0" aria-label="Scrollable worksheet">
                <table className="response-workbook-table">
                  <thead><tr>{selectedSheet.columns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}</tr></thead>
                  <tbody>
                    {visibleRows.length ? visibleRows.map((row) => (
                      <tr key={row.response_id}>
                        {selectedSheet.columns.map((column) => (
                          <td key={column.key} title={displayCell(row[column.key])}>
                            {displayCell(row[column.key]) || <span className="response-workbook-empty-cell">—</span>}
                          </td>
                        ))}
                      </tr>
                    )) : <tr><td className="response-workbook-no-rows" colSpan={selectedSheet.columns.length}>No matching responses in this worksheet.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
