import { useCallback, useEffect, useState } from 'react';
import { BarChart3, CheckCircle2, Download, FileText, MapPin } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import api from '../../services/api';

export default function AnalyticsPage() {
  const [overview, setOverview] = useState(null);
  const [selectedSurveyId, setSelectedSurveyId] = useState('');
  const [surveyDetail, setSurveyDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/analytics/overview');
      setOverview(data);
      if (data.survey_wise_stats?.length > 0) {
        setSelectedSurveyId((prev) => prev || data.survey_wise_stats[0].survey_id);
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load analytics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (!selectedSurveyId) return;
    let active = true;
    (async () => {
      try {
        const { data } = await api.get(`/analytics/surveys/${selectedSurveyId}`);
        if (active) setSurveyDetail(data);
      } catch {
        // Ignore individual survey detail errors
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedSurveyId]);

  const handleDownloadPdf = async () => {
    if (!selectedSurveyId) return;
    setDownloading(true);
    setError('');
    try {
      const response = await api.get(`/analytics/surveys/${selectedSurveyId}/pdf`, {
        responseType: 'blob',
      });
      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `survey-report-${selectedSurveyId.slice(0, 8)}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to generate PDF report.');
    } finally {
      setDownloading(false);
    }
  };

  if (loading) return <div className="card">Loading analytics from PostgreSQL...</div>;
  if (error && !overview) return <div className="alert alert-error">{error}</div>;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Analytics & PDF Reports</h1>
          <p className="page-subtitle">Real-time response metrics, surveyor & team performance, and ReportLab PDF exports</p>
        </div>
        {selectedSurveyId && (
          <button type="button" className="btn btn-primary" onClick={handleDownloadPdf} disabled={downloading}>
            <Download size={16} />
            {downloading ? 'Generating PDF...' : 'Download PDF Report'}
          </button>
        )}
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {overview && (
        <>
          <div className="stats-grid">
            <div className="card stat-card">
              <div>
                <div className="stat-label">Total Responses</div>
                <div className="stat-value">{overview.total_responses}</div>
              </div>
              <div className="stat-icon"><FileText size={20} /></div>
            </div>
            <div className="card stat-card">
              <div>
                <div className="stat-label">Completion Rate</div>
                <div className="stat-value">{overview.completion_rate_pct}%</div>
              </div>
              <div className="stat-icon"><CheckCircle2 size={20} /></div>
            </div>
            <div className="card stat-card">
              <div>
                <div className="stat-label">GPS-Tagged Responses</div>
                <div className="stat-value">{overview.gps_tagged_responses}</div>
              </div>
              <div className="stat-icon"><MapPin size={20} /></div>
            </div>
            <div className="card stat-card">
              <div>
                <div className="stat-label">Field Visits</div>
                <div className="stat-value">{overview.field_visits_count}</div>
              </div>
              <div className="stat-icon"><BarChart3 size={20} /></div>
            </div>
          </div>

          <div className="grid-2" style={{ marginBottom: 20 }}>
            <div className="card">
              <h2 className="card-title">Date-Wise Responses</h2>
              {overview.date_wise_responses.length === 0 ? (
                <div className="empty-state">No response dates recorded yet.</div>
              ) : (
                <div style={{ width: '100%', height: 260 }}>
                  <ResponsiveContainer>
                    <AreaChart data={overview.date_wise_responses}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                      <XAxis dataKey="date" fontSize={12} stroke="var(--text-muted)" />
                      <YAxis allowDecimals={false} fontSize={12} stroke="var(--text-muted)" />
                      <Tooltip />
                      <Area type="monotone" dataKey="count" stroke="#2F6F92" fill="#E6F3FA" strokeWidth={2} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="card">
              <h2 className="card-title">Surveyor Performance</h2>
              {overview.surveyor_performance.length === 0 ? (
                <div className="empty-state">No surveyors registered yet.</div>
              ) : (
                <div style={{ width: '100%', height: 260 }}>
                  <ResponsiveContainer>
                    <BarChart data={overview.surveyor_performance}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                      <XAxis dataKey="name" fontSize={12} stroke="var(--text-muted)" />
                      <YAxis allowDecimals={false} fontSize={12} stroke="var(--text-muted)" />
                      <Tooltip />
                      <Bar dataKey="responses_collected" name="Responses" fill="#2F6F92" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          <div className="grid-2" style={{ marginBottom: 20 }}>
            <div className="card">
              <h2 className="card-title">Survey-Wise Statistics</h2>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Survey</th>
                      <th>Status</th>
                      <th>Responses</th>
                      <th>Completion</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.survey_wise_stats.map((s) => (
                      <tr
                        key={s.survey_id}
                        style={{ cursor: 'pointer', background: s.survey_id === selectedSurveyId ? 'var(--primary-soft)' : undefined }}
                        onClick={() => setSelectedSurveyId(s.survey_id)}
                      >
                        <td style={{ fontWeight: 600 }}>{s.title}</td>
                        <td><span className="badge badge-neutral">{s.status}</span></td>
                        <td>{s.total_responses}</td>
                        <td>{s.completion_rate_pct}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card">
              <h2 className="card-title">Team Performance</h2>
              {overview.team_performance.length === 0 ? (
                <div className="empty-state">No teams created yet.</div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Team</th>
                        <th>Members</th>
                        <th>Responses Collected</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overview.team_performance.map((t) => (
                        <tr key={t.team_id}>
                          <td style={{ fontWeight: 600 }}>{t.team_name}</td>
                          <td>{t.member_count}</td>
                          <td>{t.responses_collected}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {surveyDetail && (
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <h2 className="card-title" style={{ margin: 0 }}>
                  Survey Breakdown: {surveyDetail.title}
                </h2>
                <select
                  className="form-control"
                  style={{ width: 260 }}
                  value={selectedSurveyId}
                  onChange={(e) => setSelectedSurveyId(e.target.value)}
                >
                  {overview.survey_wise_stats.map((s) => (
                    <option key={s.survey_id} value={s.survey_id}>{s.title}</option>
                  ))}
                </select>
              </div>
              {surveyDetail.question_summaries.length === 0 ? (
                <div className="empty-state">No questions in this survey version.</div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Question</th>
                        <th>Type</th>
                        <th>Answers</th>
                        <th>Summary</th>
                      </tr>
                    </thead>
                    <tbody>
                      {surveyDetail.question_summaries.map((q) => (
                        <tr key={q.question_id}>
                          <td style={{ fontWeight: 500 }}>{q.question_text}</td>
                          <td><span className="badge badge-neutral">{q.question_type}</span></td>
                          <td>{q.answer_count}</td>
                          <td style={{ color: 'var(--text-secondary)' }}>{q.summary}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
