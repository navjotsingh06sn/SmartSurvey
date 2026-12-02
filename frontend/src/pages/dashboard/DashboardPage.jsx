import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Clock,
  FileCheck2,
  Map,
  Plus,
  UserCheck,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import SurveyorCharacter from '../../components/characters/SurveyorCharacter';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/api';

function StatCard({ label, value, description, trend, icon: Icon, tone = 'emerald' }) {
  const iconStyles = {
    emerald: { background: 'var(--ef-soft-mint)', color: 'var(--ef-deep-emerald)' },
    pending: { background: 'var(--status-pending-bg)', color: 'var(--status-pending)' },
    overdue: { background: 'var(--status-overdue-bg)', color: 'var(--status-overdue)' },
  };

  return (
    <div className="card stat-card">
      <div className="stat-card-top">
        <div>
          <div className="stat-label">{label}</div>
          <div className="stat-value">{value}</div>
        </div>
        <div className="stat-icon" style={iconStyles[tone] || iconStyles.emerald}>
          <Icon size={20} />
        </div>
      </div>
      <div className="stat-meta">
        <span>{description}</span>
        {trend && <span className="stat-trend">{trend}</span>}
      </div>
    </div>
  );
}

const ACTIVITY_LABELS = {
  'assignment.create': 'Assignment created',
  'assignment.update': 'Assignment updated',
  'field_session.start': 'Field session started',
  'field_session.end': 'Field session ended',
  'report.generate_pdf': 'PDF report generated',
  'response.submit': 'Response submitted',
  'survey.create': 'Survey created',
  'survey.create_version': 'Survey version created',
  'survey.delete': 'Survey deleted',
  'survey.publish_version': 'Survey version published',
  'survey.save_builder': 'Survey questions saved',
  'survey.update': 'Survey updated',
  'team.create': 'Team created',
  'user.admin_update': 'User account updated',
  'user.approve': 'User approved',
  'user.change_password': 'Password changed',
  'user.login': 'Signed in',
  'user.register': 'Account registered',
  'user.reset_password': 'Password reset',
  'user.update_profile': 'Profile updated',
  'user.verify_email': 'Email verified',
};

function formatActivityAction(action) {
  if (!action) return 'User activity';
  return ACTIVITY_LABELS[action] || action.replace(/[._]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatActivityTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function formatEntityType(value) {
  return value ? value.replace(/[._]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()) : '—';
}

function RecentActivitiesCard({ activities }) {
  return (
    <div className="card">
      <h2 className="card-title">Recent System Activities</h2>
      {!activities || activities.length === 0 ? (
        <div className="empty-state">No recorded activity yet.</div>
      ) : (
        <div className="table-wrap">
          <table className="activity-table">
            <thead>
              <tr>
                <th>Action</th>
                <th>Actor</th>
                <th>Entity</th>
                <th>Time</th>
              </tr>
            </thead>
            <tbody>
              {activities.map((item) => (
                <tr key={item.id}>
                  <td data-label="Action" className="activity-action" title={item.action || ''}>
                    {formatActivityAction(item.action)}
                  </td>
                  <td data-label="Actor" className="activity-actor">{item.actor_name || item.actor_email || 'System'}</td>
                  <td data-label="Entity">
                    <span className="badge badge-info">{formatEntityType(item.entity_type)}</span>
                  </td>
                  <td data-label="Time" className="activity-time">
                    {formatActivityTime(item.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data } = await api.get('/dashboard/summary');
        if (active) setSummary(data);
      } catch (err) {
        if (active) setError(err.response?.data?.detail || 'Failed to load dashboard data.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return <div className="card">Loading dashboard from PostgreSQL...</div>;
  }

  if (error) {
    return <div className="alert alert-error">{error}</div>;
  }

  const formattedDate = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const activePct =
    summary?.total_surveys > 0
      ? `${Math.round((summary.active_surveys / summary.total_surveys) * 100)}% live`
      : null;

  const completedTotal = (summary?.closed_surveys || 0) + (summary?.completed_assignments || 0);
  const completionPct =
    summary?.total_surveys > 0
      ? `${Math.round((summary.closed_surveys / summary.total_surveys) * 100)}% closed`
      : null;

  return (
    <div>
      <div className="hero-banner">
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ flexShrink: 0, display: 'grid', placeItems: 'center' }}>
            <SurveyorCharacter pose="wave" size={76} />
          </div>
          <div>
            <div className="hero-date">{formattedDate}</div>
            <h1 className="hero-title">
              Welcome back, {user?.profile?.full_name || user?.email}
            </h1>
            <p className="hero-subtitle">
              {user?.role === 'admin'
                ? 'Monitor field operations, survey progress, and live response analytics.'
                : `Live overview for your ${user?.role} workspace.`}
            </p>
          </div>
        </div>

        <div className="hero-actions">
          {user?.role === 'admin' && (
            <>
              <Link to="/surveys" className="btn btn-hero-light" style={{ textDecoration: 'none' }}>
                <Plus size={15} /> New Survey
              </Link>
              <Link to="/assignments" className="btn btn-hero-glass" style={{ textDecoration: 'none' }}>
                <ClipboardCheck size={15} /> Assign Survey
              </Link>
              <Link to="/live-map" className="btn btn-hero-glass" style={{ textDecoration: 'none' }}>
                <Map size={15} /> Live Map
              </Link>
              <Link to="/analytics" className="btn btn-hero-glass" style={{ textDecoration: 'none' }}>
                <BarChart3 size={15} /> Analytics
              </Link>
            </>
          )}
          {user?.role === 'surveyor' && (
            <Link to="/field" className="btn btn-hero-light" style={{ textDecoration: 'none' }}>
              <Activity size={15} /> Open Field Workspace
            </Link>
          )}
          {user?.role === 'collaborator' && (
            <Link to="/analytics" className="btn btn-hero-light" style={{ textDecoration: 'none' }}>
              <BarChart3 size={15} /> View Analytics
            </Link>
          )}
        </div>
      </div>

      {user?.role === 'admin' && summary && (
        <>
          <div className="stats-grid-3">
            <StatCard
              label="Total Surveys"
              value={summary.total_surveys}
              description="All surveys in repository"
              trend={`${summary.draft_surveys} drafts`}
              icon={ClipboardList}
            />
            <StatCard
              label="Active Surveys"
              value={summary.active_surveys}
              description="Published & collecting responses"
              trend={activePct}
              icon={CheckCircle2}
            />
            <StatCard
              label="Total Surveyors"
              value={summary.total_surveyors}
              description={`${summary.active_field_sessions} active surveyor sessions`}
              trend={`${summary.pending_approvals} pending approval`}
              icon={UserCheck}
            />
            <StatCard
              label="Completed Surveys"
              value={completedTotal}
              description={`${summary.completed_assignments} assignments completed`}
              trend={completionPct}
              icon={FileCheck2}
            />
            <StatCard
              label="Pending Surveys"
              value={summary.pending_assignments}
              description="Assignments awaiting completion"
              trend={`${summary.total_responses} responses`}
              icon={Clock}
              tone="pending"
            />
            <StatCard
              label="Overdue Surveys"
              value={summary.overdue_assignments}
              description="Assignments past due date"
              icon={AlertTriangle}
              tone="overdue"
            />
          </div>

          <div className="grid-2">
            <div className="card">
              <h2 className="card-title">Survey Status Breakdown</h2>
              <div style={{ width: '100%', height: 270 }}>
                <ResponsiveContainer>
                  <BarChart data={summary.survey_status_breakdown}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                    <XAxis dataKey="name" stroke="var(--text-muted)" fontSize={12.5} />
                    <YAxis allowDecimals={false} stroke="var(--text-muted)" fontSize={12.5} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-color)',
                        borderRadius: 8,
                      }}
                    />
                    <Bar dataKey="value" fill="#2F6F92" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <RecentActivitiesCard activities={summary.recent_activities} />
          </div>
        </>
      )}

      {user?.role === 'surveyor' && summary && (
        <>
          <div className="stats-grid">
            <StatCard
              label="Assigned Surveys"
              value={summary.assigned_surveys}
              description="Total surveys assigned to you"
              icon={ClipboardList}
            />
            <StatCard
              label="Pending Work"
              value={summary.pending_assignments}
              description="In-progress or awaiting start"
              icon={Clock}
              tone="pending"
            />
            <StatCard
              label="Completed Work"
              value={summary.completed_assignments}
              description="Finished field assignments"
              icon={CheckCircle2}
            />
            <StatCard
              label="Published Surveys"
              value={summary.published_surveys_available}
              description="Available in catalog"
              icon={FileCheck2}
            />
          </div>
          <RecentActivitiesCard activities={summary.recent_activities} />
        </>
      )}

      {user?.role === 'collaborator' && summary && (
        <>
          <div className="stats-grid">
            <StatCard
              label="Accessible Surveys"
              value={summary.accessible_surveys}
              description="Shared published surveys"
              icon={ClipboardList}
            />
            <StatCard
              label="Active Surveys"
              value={summary.active_surveys}
              description="Currently collecting responses"
              icon={CheckCircle2}
            />
            <StatCard
              label="Total Responses"
              value={summary.total_responses}
              description="Collected across surveys"
              icon={FileCheck2}
            />
          </div>
          <RecentActivitiesCard activities={summary.recent_activities} />
        </>
      )}
    </div>
  );
}
